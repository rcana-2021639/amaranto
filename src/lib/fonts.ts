import { Instrument_Serif, JetBrains_Mono, Plus_Jakarta_Sans, Sora } from "next/font/google";

/**
 * Cuatro familias, cuatro trabajos distintos. Nada es decorativo por accidente.
 *
 * - Sora          → titulares de producto. Geométrica, segura, con carácter.
 * - Instrument    → acentos editoriales. Aporta el registro humano y elegante.
 * - Plus Jakarta  → cuerpo e interfaz. Altura de x generosa y formas abiertas:
 *                   es la razón por la que un usuario de 70 años lee sin esfuerzo.
 * - JetBrains     → dato clínico. Dosis, valores de laboratorio, identificadores
 *                   y marcas de tiempo, donde la alineación importa más que el estilo.
 */

export const fontDisplay = Sora({
  variable: "--font-sora",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
});

export const fontSerif = Instrument_Serif({
  variable: "--font-instrument",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  display: "swap",
});

export const fontSans = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin", "latin-ext"],
  display: "swap",
});

export const fontMono = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
  display: "swap",
});

export const fontVariables = [
  fontDisplay.variable,
  fontSerif.variable,
  fontSans.variable,
  fontMono.variable,
].join(" ");
