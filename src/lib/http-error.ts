export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "HttpError";
  }

  static badRequest(msg = "Permintaan tidak valid", details?: unknown) {
    return new HttpError(400, msg, details);
  }
  static unauthorized(msg = "Silakan login terlebih dahulu") {
    return new HttpError(401, msg);
  }
  static forbidden(msg = "Akses ditolak") {
    return new HttpError(403, msg);
  }
  static notFound(msg = "Data tidak ditemukan") {
    return new HttpError(404, msg);
  }
  static conflict(msg = "Data sudah ada") {
    return new HttpError(409, msg);
  }
}
