# -*- coding: utf-8 -*-
{
    'name': 'Fulfillment API',
    'version': '17.0.1.0.0',
    'summary': 'Schlanker REST-Controller für externe Fulfillment-Orders (Neuversand, Tausch, Rückholung)',
    'description': """
Stellt eine schlanke, stabile REST-Schnittstelle bereit, über die externe Systeme
(z.B. OSS/BSS) Fulfillment-Aufträge anlegen und deren Status abfragen können,
ohne die internen Odoo-Modelle (sale.order, stock.picking) direkt zu kennen.

Konsument dieser Schnittstelle ist im Regelfall die Node.js/Express-Fassade,
nicht das OSS/BSS direkt.
    """,
    'category': 'Inventory/Inventory',
    'author': 'Quickline AG',
    'depends': ['sale', 'sale_management', 'stock'],
    'data': [
        'security/ir.model.access.csv',
        'views/sale_order_views.xml',
    ],
    'installable': True,
    'application': False,
    'license': 'LGPL-3',
}
