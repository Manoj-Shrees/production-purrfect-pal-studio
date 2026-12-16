import { Request, Response } from 'express';
export declare class RelayController {
    /**
     * GET /api/v1/relay/regions
     * Lists global Zero-Config 5G Relay edge nodes and readiness status
     */
    static getRegions(_req: Request, res: Response): Promise<void>;
    /**
     * POST /api/v1/relay/allocate
     * Strictly verifies Ravn Pro+ entitlement (Purrfect Pal Ed25519 license OR Apple StoreKit 2 JWS)
     * before allocating a signed Zero-Config 5G Relay tunnel grant.
     */
    static allocate(req: Request, res: Response): Promise<void>;
}
