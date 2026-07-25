import { NextResponse, type NextRequest } from "next/server";

/**
 * CAPA 1 · Perímetro.
 *
 * Todo lo que entra pasa por aquí antes de tocar una sola línea de lógica de
 * negocio. Se ocupa de lo que no debe depender de que un desarrollador se
 * acuerde de hacerlo en cada ruta: cabeceras de seguridad, CSP con nonce,
 * métodos permitidos y bloqueo de rutas internas.
 *
 * Se ejecuta en el runtime Edge, así que aquí solo hay Web APIs.
 *
 * Nota: en Next 16 esta capa se llama `proxy` (antes `middleware`). Es el
 * mismo punto de intercepción, con el nombre actualizado.
 */

/** Métodos que la aplicación usa. Cualquier otro se rechaza en la puerta. */
const ALLOWED_METHODS = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]);

/** Rutas que jamás deben responder en producción. */
const BLOCKED_PATHS = [/^\/\.env/, /^\/\.git/, /^\/wp-admin/, /^\/wp-login/, /\/\.well-known\/security\.txt$/i];

function generateNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

export default function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (!ALLOWED_METHODS.has(request.method)) {
    return new NextResponse("Método no permitido", { status: 405 });
  }

  if (BLOCKED_PATHS.some((pattern) => pattern.test(pathname))) {
    return new NextResponse("No encontrado", { status: 404 });
  }

  const isProduction = process.env.NODE_ENV === "production";
  const nonce = generateNonce();

  /**
   * CSP estricta basada en nonce.
   *
   * En desarrollo se permite 'unsafe-eval' porque el refresco en caliente de
   * Next lo necesita; en producción no. `strict-dynamic` deja que los scripts
   * con nonce carguen sus dependencias sin abrir la puerta a todo el dominio.
   */
  const csp = [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' ${isProduction ? "" : "'unsafe-eval'"}`.trim(),
    // Tailwind y Radix inyectan estilos en línea; no hay forma de usar nonce ahí.
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' blob: data: https://*.public.blob.vercel-storage.com`,
    `font-src 'self' data:`,
    `connect-src 'self' https://*.public.blob.vercel-storage.com${isProduction ? "" : " ws: wss:"}`,
    `media-src 'self' blob:`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
    `frame-src 'none'`,
    `worker-src 'self' blob:`,
    `manifest-src 'self'`,
    isProduction ? `upgrade-insecure-requests` : "",
  ]
    .filter(Boolean)
    .join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);

  const response = NextResponse.next({ request: { headers: requestHeaders } });

  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("X-DNS-Prefetch-Control", "off");
  response.headers.set("Cross-Origin-Opener-Policy", "same-origin");
  response.headers.set("Cross-Origin-Resource-Policy", "same-origin");
  response.headers.set("Origin-Agent-Cluster", "?1");

  /**
   * Se desactivan explícitamente todas las capacidades del navegador que la
   * aplicación no usa. El micrófono y la geolocalización sí se permiten
   * (Modo Consulta y compartir ubicación en emergencia), pero solo en el
   * propio origen.
   */
  response.headers.set(
    "Permissions-Policy",
    [
      "accelerometer=()",
      "ambient-light-sensor=()",
      "autoplay=(self)",
      "battery=()",
      "camera=(self)",
      "display-capture=()",
      "geolocation=(self)",
      "gyroscope=()",
      "magnetometer=()",
      "microphone=(self)",
      "midi=()",
      "payment=()",
      "usb=()",
      "interest-cohort=()",
    ].join(", "),
  );

  if (isProduction) {
    response.headers.set(
      "Strict-Transport-Security",
      "max-age=63072000; includeSubDomains; preload",
    );
  }

  // Las vistas de emergencia y las respuestas de API nunca se cachean:
  // información clínica en una caché intermedia es una filtración esperando.
  if (pathname.startsWith("/emergency") || pathname.startsWith("/api") || pathname.startsWith("/medical")) {
    response.headers.set("Cache-Control", "no-store, no-cache, must-revalidate, private");
    response.headers.set("Pragma", "no-cache");
  }

  return response;
}

export const config = {
  matcher: [
    /**
     * Todo excepto los estáticos de Next y los archivos de imagen, que no
     * necesitan cabeceras de seguridad y sí se benefician de la caché.
     */
    {
      source: "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?)$).*)",
      missing: [{ type: "header", key: "next-router-prefetch" }],
    },
  ],
};
