import { body } from "express-validator";

export default [
    body("name")
        .exists()
        .withMessage("Product name is required")
        .isString()
        .withMessage("Product name should be a string")
        .trim()
        .notEmpty()
        .withMessage("Product name is required")
        .isLength({ max: 200 })
        .withMessage("Product name is too long"),
    body("description")
        .exists()
        .withMessage("Description is required")
        .isString()
        .withMessage("Description should be a string")
        .trim()
        .notEmpty()
        .withMessage("Description is required")
        .isLength({ max: 2000 })
        .withMessage("Description is too long"),
    body("priceConfiguration")
        .exists()
        .withMessage("Price Configuration is required"),
    body("attributes").exists().withMessage("Attributes field is required"),
    body("tenantId")
        .exists()
        .withMessage("Tenant ID field is required")
        .custom((value) => {
            const raw = String(value);
            if (!/^\d{1,15}$/.test(raw) || Number(raw) < 1) {
                throw new Error("Invalid tenantId");
            }
            return true;
        }),
    body("categoryId")
        .exists()
        .withMessage("Category ID field is required")
        .isMongoId()
        .withMessage("Invalid category ID"),
    body("isPublish")
        .optional()
        .custom((value) => {
            if (![true, false, "true", "false"].includes(value)) {
                throw new Error("Invalid isPublish value");
            }
            return true;
        }),
    body("image").custom((_value, { req }) => {
        const files = (req as unknown as { files?: Record<string, unknown> })
            .files;
        if (!files || !files.image)
            throw new Error("Product image is required");
        return true;
    }),
];
