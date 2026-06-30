# -*- coding: utf-8 -*-
import json
import logging
from datetime import datetime

from odoo import http
from odoo.http import request

_logger = logging.getLogger(__name__)


def _check_api_key():
    """
    Prüft den X-Api-Key-Header gegen einen in Odoo konfigurierbaren Wert
    (System Parameter, unter Einstellungen > Technisch > Systemparameter
    als 'fulfillment_api.incoming_key' anzulegen).

    Bewusst simpler Shared-Secret-Schutz für den Anfang, analog zur
    Express-Schicht - beide Seiten teilen sich KEINEN Key, jede Seite hat
    ihren eigenen (Express prüft den Key vom OSS/BSS, Odoo prüft den Key
    von der Express-Schicht).
    """
    provided_key = request.httprequest.headers.get('X-Api-Key')
    expected_key = request.env['ir.config_parameter'].sudo().get_param(
        'fulfillment_api.incoming_key'
    )

    if not expected_key:
        _logger.error('fulfillment_api.incoming_key ist nicht konfiguriert.')
        return False

    return provided_key == expected_key


def _parse_json_body():
    """
    Liest und parst den rohen HTTP-Body als JSON.
    Nötig, weil wir type='http' statt type='json' nutzen - Odoo's eigenes
    type='json' erwartet eine JSON-RPC-2.0-Hülle ({"jsonrpc":"2.0","params":{...}}),
    was nicht zum reinen REST-JSON passt, das die Express-Schicht sendet.
    """
    try:
        raw_body = request.httprequest.get_data()
        if not raw_body:
            return {}, None
        return json.loads(raw_body), None
    except (ValueError, TypeError) as e:
        return None, str(e)


def _json_response(payload, status=200):
    return request.make_response(
        json.dumps(payload),
        status=status,
        headers=[('Content-Type', 'application/json')],
    )


def _error_response(status, error_code, message, extra=None):
    payload = {'error': error_code, 'message': message}
    if extra:
        payload.update(extra)
    return _json_response(payload, status=status)


def _serialize_order(order):
    """Übersetzt eine sale.order in die Antwortstruktur, die die Express-Schicht erwartet."""
    outbound_picking = order.picking_ids.filtered(
        lambda p: p.picking_type_id.code == 'outgoing'
    )[:1]

    in_transit = False
    tracking_number = None
    carrier_name = None

    if outbound_picking:
        tracking_number = getattr(outbound_picking, 'carrier_tracking_ref', None) or None
        carrier_id = getattr(outbound_picking, 'carrier_id', False)
        carrier_name = carrier_id.name if carrier_id else None
        # Odoo führt "in Transit" nicht als eigenen state - wir leiten es heuristisch ab:
        # Picking ist 'assigned' (bereit) UND hat bereits eine Tracking-Nummer gesetzt.
        in_transit = outbound_picking.state == 'assigned' and bool(tracking_number)

    return_state = None
    return_in_transit = False
    if order.x_return_picking_id:
        return_state = order.x_return_picking_id.state
        return_in_transit = (
            order.x_return_picking_id.state == 'assigned'
            and bool(getattr(order.x_return_picking_id, 'carrier_tracking_ref', None))
        )

    return {
        'externalRef': order.x_external_ref,
        'orderType': order.x_order_type,
        'state': outbound_picking.state if outbound_picking else order.state,
        'inTransit': in_transit,
        'trackingNumber': tracking_number,
        'carrier': carrier_name,
        'createdAt': order.create_date.isoformat() if order.create_date else None,
        'lastUpdatedAt': order.write_date.isoformat() if order.write_date else None,
        'returnState': return_state,
        'returnInTransit': return_in_transit,
    }


class FulfillmentApiController(http.Controller):

    @http.route('/api/v1/fulfillment-orders', type='http', auth='public', methods=['POST'], csrf=False)
    def create_order(self, **kwargs):
        if not _check_api_key():
            return _error_response(401, 'UNAUTHORIZED', 'Ungültiger oder fehlender API-Key.')

        payload, parse_error = _parse_json_body()
        if parse_error:
            return _error_response(400, 'VALIDATION_ERROR', f'Invalid JSON data: {parse_error}')

        external_ref = payload.get('externalRef')
        order_type = payload.get('orderType')
        customer = payload.get('customer') or {}
        items = payload.get('items') or []
        return_item = payload.get('returnItem')

        if not external_ref or not order_type or not items:
            return _error_response(
                400, 'VALIDATION_ERROR', 'externalRef, orderType und items sind erforderlich.'
            )

        env = request.env(su=True)

        # Idempotenz: existiert die externalRef schon, nicht doppelt anlegen
        existing = env['sale.order'].search([('x_external_ref', '=', external_ref)], limit=1)
        if existing:
            return _error_response(
                409, 'ORDER_ALREADY_EXISTS',
                f'Eine Order mit externalRef "{external_ref}" existiert bereits.',
            )

        partner = env['res.partner'].search(
            [('ref', '=', customer.get('customerId'))], limit=1
        )
        if not partner:
            address = customer.get('address') or {}
            partner = env['res.partner'].create({
                'ref': customer.get('customerId'),
                'name': address.get('name', customer.get('customerId')),
                'street': address.get('street'),
                'street2': address.get('street2'),
                'zip': address.get('zip'),
                'city': address.get('city'),
                'phone': customer.get('phone'),
                'email': customer.get('email'),
            })

        order_lines = []
        for item in items:
            product = env['product.product'].search(
                [('default_code', '=', item.get('sku'))], limit=1
            )
            if not product:
                return _error_response(
                    400, 'UNKNOWN_SKU', f'Unbekannte SKU: {item.get("sku")}'
                )
            order_lines.append((0, 0, {
                'product_id': product.id,
                'product_uom_qty': item.get('quantity', 1),
            }))

        order = env['sale.order'].create({
            'partner_id': partner.id,
            'x_external_ref': external_ref,
            'x_order_type': order_type,
            'order_line': order_lines,
        })
        order.action_confirm()

        # Bei REPLACEMENT/RETURN: separaten Rückholungs-Picking anlegen
        if order_type in ('REPLACEMENT', 'RETURN') and return_item:
            return_picking_type = env['stock.picking.type'].search(
                [('code', '=', 'incoming')], limit=1
            )
            return_product = env['product.product'].search(
                [('default_code', '=', return_item.get('sku'))], limit=1
            )
            if return_picking_type and return_product:
                return_picking = env['stock.picking'].create({
                    'picking_type_id': return_picking_type.id,
                    'partner_id': partner.id,
                    'origin': external_ref,
                    'move_ids': [(0, 0, {
                        'name': return_product.display_name,
                        'product_id': return_product.id,
                        'product_uom_qty': 1,
                        'product_uom': return_product.uom_id.id,
                        'location_id': partner.property_stock_customer.id,
                        'location_dest_id': return_picking_type.default_location_dest_id.id,
                    })],
                })
                order.x_return_picking_id = return_picking.id

        return _json_response(_serialize_order(order), status=201)

    @http.route('/api/v1/fulfillment-orders/<string:external_ref>', type='http', auth='public', methods=['GET'], csrf=False)
    def get_order(self, external_ref, **kwargs):
        if not _check_api_key():
            return _error_response(401, 'UNAUTHORIZED', 'Ungültiger oder fehlender API-Key.')

        order = request.env(su=True)['sale.order'].search(
            [('x_external_ref', '=', external_ref)], limit=1
        )
        if not order:
            return _error_response(
                404, 'ORDER_NOT_FOUND', f'Kein Auftrag mit externalRef "{external_ref}" gefunden.'
            )

        return _json_response(_serialize_order(order))

    @http.route('/api/v1/fulfillment-orders/<string:external_ref>/cancel', type='http', auth='public', methods=['POST'], csrf=False)
    def cancel_order(self, external_ref, **kwargs):
        if not _check_api_key():
            return _error_response(401, 'UNAUTHORIZED', 'Ungültiger oder fehlender API-Key.')

        payload, parse_error = _parse_json_body()
        if parse_error:
            return _error_response(400, 'VALIDATION_ERROR', f'Invalid JSON data: {parse_error}')

        order = request.env(su=True)['sale.order'].search(
            [('x_external_ref', '=', external_ref)], limit=1
        )
        if not order:
            return _error_response(
                404, 'ORDER_NOT_FOUND', f'Kein Auftrag mit externalRef "{external_ref}" gefunden.'
            )

        outbound_picking = order.picking_ids.filtered(
            lambda p: p.picking_type_id.code == 'outgoing'
        )[:1]
        if outbound_picking and outbound_picking.state in ('done', 'cancel'):
            return _error_response(
                409, 'CANCEL_NOT_ALLOWED',
                'Auftrag wurde bereits versendet oder ist bereits storniert und kann nicht mehr storniert werden.',
            )

        order.action_cancel()
        return _json_response(_serialize_order(order))

    @http.route('/api/v1/fulfillment-orders', type='http', auth='public', methods=['GET'], csrf=False)
    def list_orders(self, since=None, status=None, **kwargs):
        if not _check_api_key():
            return _error_response(401, 'UNAUTHORIZED', 'Ungültiger oder fehlender API-Key.')

        domain = [('x_external_ref', '!=', False)]
        if since:
            try:
                since_dt = datetime.fromisoformat(since)
                domain.append(('write_date', '>=', since_dt))
            except ValueError:
                return _error_response(400, 'VALIDATION_ERROR', 'since muss ein ISO-Datum sein.')

        orders = request.env(su=True)['sale.order'].search(domain, limit=200)
        serialized = [_serialize_order(o) for o in orders]

        if status:
            serialized = [o for o in serialized if o['state'] == status]

        return _json_response({'orders': serialized})
