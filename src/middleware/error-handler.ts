import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError, z } from "zod";
import { Prisma } from "../generated/prisma/client.js";
import { HttpError } from "../lib/http-error.js";
import { logger } from "../lib/logger.js";

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ error: "Endpoint tidak ditemukan" });
};

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, details: err.details });
    return;
  }

  if (err instanceof ZodError) {
    res
      .status(400)
      .json({ error: "Validasi gagal", details: z.flattenError(err) });
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      res.status(409).json({ error: "Data sudah ada (duplikat)" });
      return;
    }
    if (err.code === "P2025") {
      res.status(404).json({ error: "Data tidak ditemukan" });
      return;
    }
  }

  logger.error({ err, path: req.path }, "Unhandled error");
  res.status(500).json({ error: "Terjadi kesalahan pada server" });
};
