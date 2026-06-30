const Joi = require('joi');
const { ORDER_TYPES } = require('../services/statusMapping');

const addressSchema = Joi.object({
  name: Joi.string().max(120).required(),
  street: Joi.string().max(120).required(),
  street2: Joi.string().max(120).allow('', null),
  zip: Joi.string().max(20).required(),
  city: Joi.string().max(80).required(),
  countryCode: Joi.string().length(2).uppercase().required(), // ISO 3166-1 alpha-2, z.B. "CH"
});

const lineItemSchema = Joi.object({
  sku: Joi.string().max(64).required(),
  quantity: Joi.number().integer().min(1).required(),
  serialNumber: Joi.string().max(64).allow('', null), // relevant bei Tausch/Rückholung von Hardware
});

const createOrderSchema = Joi.object({
  externalRef: Joi.string().max(64).required(), // z.B. Bestell-/Ticketnummer aus OSS/BSS
  orderType: Joi.string()
    .valid(...Object.values(ORDER_TYPES))
    .required(),
  customer: Joi.object({
    customerId: Joi.string().max(64).required(), // Quickline-interne Kundennummer
    address: addressSchema.required(),
    phone: Joi.string().max(30).allow('', null),
    email: Joi.string().email().allow('', null),
  }).required(),
  items: Joi.array().items(lineItemSchema).min(1).required(),
  // Bei REPLACEMENT/RETURN: Referenz auf das Gerät, das zurückkommt
  returnItem: Joi.object({
    sku: Joi.string().max(64).required(),
    serialNumber: Joi.string().max(64).allow('', null),
    reason: Joi.string().max(200).allow('', null), // z.B. "defekt", "Kundenwunsch"
  }).when('orderType', {
    is: Joi.valid(ORDER_TYPES.REPLACEMENT, ORDER_TYPES.RETURN),
    then: Joi.required(),
    otherwise: Joi.forbidden(),
  }),
  notes: Joi.string().max(500).allow('', null),
});

const cancelOrderSchema = Joi.object({
  reason: Joi.string().max(200).allow('', null),
});

module.exports = {
  createOrderSchema,
  cancelOrderSchema,
};
