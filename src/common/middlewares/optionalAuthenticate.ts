import { expressjwt, type GetVerificationKey } from "express-jwt";
import jwksClient from "jwks-rsa";
import { Request } from "express";
import config from "config";
import { AuthCookie } from "../types";

const verify = expressjwt({
    secret: jwksClient.expressJwtSecret({
        jwksUri: config.get<string>("auth.jwksUri"),
        cache: true,
        rateLimit: true,
    }) as GetVerificationKey,
    algorithms: ["RS256"],
    issuer: "auth-service",
    credentialsRequired: false,
    getToken(req: Request) {
        const authHeader = req.headers.authorization;
        if (typeof authHeader === "string") {
            const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
            const token = match?.[1]?.trim();
            if (token && token !== "undefined") {
                return token;
            }
        }
        const cookies = req.cookies as Partial<AuthCookie> | undefined;
        return cookies?.accessToken || undefined;
    },
});

export default function optionalAuthenticate(
    req: Request,
    res: Parameters<typeof verify>[1],
    next: Parameters<typeof verify>[2],
) {
    verify(req, res, (err?: unknown) => {
        if (err) {
            (req as Request & { auth?: unknown }).auth = undefined;
        }
        next();
    });
}
