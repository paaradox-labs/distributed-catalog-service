const FORBIDDEN_KEYS = new Set(["__proto__", "prototype", "constructor"]);

export function mapToObject(map: Map<string, unknown>) {
    if (!(map instanceof Map)) return {};
    const obj: Record<string, unknown> = {};
    for (const [key, value] of map) {
        if (typeof key !== "string" || FORBIDDEN_KEYS.has(key)) continue;
        obj[key] = value instanceof Map ? mapToObject(value) : value;
    }
    return obj;
}

export function calculateDiscount(amount: number, discount: number) {
    return (amount * discount) / 100;
}
