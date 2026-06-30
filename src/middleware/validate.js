function validateBody(schema) {
  return (req, res, next) => {
    const { error, value } = schema.validate(req.body, {
      abortEarly: false,
      stripUnknown: true,
    });

    if (error) {
      return res.status(400).json({
        error: 'VALIDATION_ERROR',
        message: 'Die Anfrage enthält ungültige oder fehlende Felder.',
        details: error.details.map((d) => d.message),
      });
    }

    req.validatedBody = value;
    next();
  };
}

module.exports = { validateBody };
