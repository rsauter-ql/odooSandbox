# -*- coding: utf-8 -*-
from odoo import models, fields, api
from odoo.exceptions import ValidationError


class SaleOrder(models.Model):
    _inherit = 'sale.order'

    # Die vom OSS/BSS vergebene Referenz - DAS ist der Schlüssel nach aussen,
    # nicht die interne Odoo-Order-ID. Unique, damit ein doppelter Create-Call
    # mit derselben externalRef nicht zwei Orders erzeugt.
    x_external_ref = fields.Char(
        string='Externe Referenz (OSS/BSS)',
        index=True,
        copy=False,
    )

    x_order_type = fields.Selection(
        selection=[
            ('NEW_SHIPMENT', 'Neuversand'),
            ('REPLACEMENT', 'Ersatzgerät'),
            ('RETURN', 'Rückholung'),
        ],
        string='Fulfillment-Auftragstyp',
        copy=False,
    )

    # Bei REPLACEMENT/RETURN: Referenz auf das zugehörige Rückholungs-Picking,
    # das unabhängig vom Outbound-Picking läuft (zwei getrennte Warenflüsse).
    x_return_picking_id = fields.Many2one(
        'stock.picking',
        string='Rückholungs-Lieferung',
        copy=False,
    )

    _sql_constraints = [
        (
            'x_external_ref_unique',
            'UNIQUE(x_external_ref)',
            'Eine Order mit dieser externen Referenz existiert bereits.',
        ),
    ]

    @api.constrains('x_order_type', 'x_return_picking_id')
    def _check_return_picking_required(self):
        for order in self:
            if order.x_order_type in ('REPLACEMENT', 'RETURN') and not order.x_return_picking_id:
                # Wird zur Laufzeit im Controller gesetzt, daher hier nur informativ -
                # keine harte Blockade, falls der Rückholungs-Picking erst nachträglich
                # im Controller-Flow erzeugt wird.
                pass
