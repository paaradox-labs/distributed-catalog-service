import createHttpError from "http-errors";
import { UploadedFile } from "express-fileupload";

export const FORBIDDEN_KEYS = new Set([
    "__proto__",
    "prototype",
    "constructor",
]);

export const isPlainObject = (
    value: unknown,
): value is Record<string, unknown> =>
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    !(value instanceof Date) &&
    !Buffer.isBuffer(value);

export const parseTenantId = (value: unknown): string => {
    if (typeof value !== "string" && typeof value !== "number") {
        throw createHttpError(400, "Invalid tenantId");
    }
    const raw = String(value).trim();
    if (!/^\d{1,15}$/.test(raw)) {
        throw createHttpError(400, "Invalid tenantId");
    }
    const parsed = Number(raw);
    if (!Number.isSafeInteger(parsed) || parsed < 1) {
        throw createHttpError(400, "Invalid tenantId");
    }
    return String(parsed);
};

export const parseBooleanField = (
    value: unknown,
    fallback = false,
): boolean => {
    if (value === undefined || value === null || value === "") return fallback;
    if (typeof value === "boolean") return value;
    if (value === "true") return true;
    if (value === "false") return false;
    throw createHttpError(400, "Invalid boolean value");
};

export const parseJsonField = (
    value: unknown,
    field: string,
    maxLength = 200 * 1024,
): unknown => {
    if (typeof value === "string") {
        if (value.length > maxLength) {
            throw createHttpError(400, `${field} is too large`);
        }
        try {
            return JSON.parse(value);
        } catch {
            throw createHttpError(400, `Invalid ${field} JSON`);
        }
    }
    if (typeof value === "object" && value !== null) {
        return value;
    }
    throw createHttpError(400, `Invalid ${field}`);
};

export const validateImageFile = (file: unknown): UploadedFile => {
    if (!file || Array.isArray(file) || !isPlainObject(file)) {
        throw createHttpError(400, "Valid image file is required");
    }
    const image = file as unknown as UploadedFile;
    if (
        !Buffer.isBuffer(image.data) ||
        image.data.length === 0 ||
        image.data.length > 500 * 1024
    ) {
        throw createHttpError(400, "Invalid image file size");
    }
    const data = image.data;
    const isPng =
        data.length >= 8 &&
        data[0] === 0x89 &&
        data[1] === 0x50 &&
        data[2] === 0x4e &&
        data[3] === 0x47 &&
        data[4] === 0x0d &&
        data[5] === 0x0a &&
        data[6] === 0x1a &&
        data[7] === 0x0a;
    const isJpeg =
        data.length >= 3 &&
        data[0] === 0xff &&
        data[1] === 0xd8 &&
        data[2] === 0xff;
    const isWebp =
        data.length >= 12 &&
        data.subarray(0, 4).toString("ascii") === "RIFF" &&
        data.subarray(8, 12).toString("ascii") === "WEBP";
    const mime =
        typeof image.mimetype === "string" ? image.mimetype.toLowerCase() : "";
    const mimeMatches =
        (mime === "image/jpeg" && isJpeg) ||
        (mime === "image/png" && isPng) ||
        (mime === "image/webp" && isWebp);
    if (!mimeMatches) {
        throw createHttpError(
            400,
            "Only valid JPEG, PNG or WebP images are allowed",
        );
    }
    return image;
};

export const parsePositiveInt = (
    value: unknown,
    field: string,
    fallback: number,
    max: number,
): number => {
    if (value === undefined || value === "") return fallback;
    if (typeof value !== "string" || !/^\d+$/.test(value)) {
        throw createHttpError(400, `Invalid ${field}`);
    }
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed < 1) {
        throw createHttpError(400, `Invalid ${field}`);
    }
    return Math.min(parsed, max);
};
