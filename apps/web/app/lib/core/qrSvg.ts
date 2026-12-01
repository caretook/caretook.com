// QR codes, the same everywhere: the access codes' print page (on the server)
// and two-factor setup. A screen imports this lazily, so `qrcode` loads only
// when a code is drawn.
import QRCode from "qrcode";

/** A QR code for `text`, as an SVG document (scales to any print size). */
export const qrSvg = (text: string) =>
  QRCode.toString(text, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: 2,
    color: { dark: "#000000", light: "#ffffff" },
  });
