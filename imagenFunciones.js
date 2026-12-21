const sharp = require('sharp');

const SHARP_OPTS = { limitInputPixels: false };
const FONDO_BLANCO = { r: 255, g: 255, b: 255 };

/**
 * Obtiene las dimensiones efectivas tras aplicar la orientación EXIF (.rotate()).
 * @param {import('sharp').Metadata} meta
 */
function dimensionesEfectivas(meta) {
  const rotada = meta.orientation >= 5 && meta.orientation <= 8;
  return {
    ancho: rotada ? meta.height : meta.width,
    alto: rotada ? meta.width : meta.height
  };
}

/**
 * Clasifica la orientación de una imagen según su relación de aspecto.
 * @param {number} ancho Ancho de la imagen en píxeles.
 * @param {number} alto Alto de la imagen en píxeles.
 * @returns {'Landscape' | 'Portrait' | 'Square'} Orientación correspondiente.
 */
function clasificarOrientacion(ancho, alto) {
  if (ancho > alto) return 'Landscape';
  if (alto > ancho) return 'Portrait';
  return 'Square';
}

/**
 * Normaliza una imagen a un formato específico (ancho x alto).
 * Crea un fondo con la imagen original desenfocada y la centra.
 * @param {string} urlImagen Ruta de la imagen de entrada.
 * @param {string} urlImagenFinal Ruta de la imagen de salida.
 * @param {number} [desenfoque=40] Nivel de desenfoque para el fondo (0-100).
 * @param {number|null} [ancho=null] Ancho en píxeles de la imagen final. Si es null, usa el original.
 * @param {number|null} [alto=null] Alto en píxeles de la imagen final. Si es null, usa el original.
 * @param {number} [calidad=80] Calidad de la compresión JPG (0-100).
 */
async function normalizaFoto(urlImagen, urlImagenFinal, desenfoque = 40, ancho = null, alto = null, calidad = 80) {
  try {
    const meta = await sharp(urlImagen, SHARP_OPTS).metadata();
    const { ancho: anchoOrig, alto: altoOrig } = dimensionesEfectivas(meta);

    const anchoFinal = ancho || anchoOrig;
    const altoFinal = alto || altoOrig;

    const frente = await sharp(urlImagen, SHARP_OPTS)
      .rotate()
      .resize(anchoFinal, altoFinal, { fit: 'inside' })
      .toBuffer();

    let fondo = sharp(urlImagen, SHARP_OPTS)
      .rotate()
      .resize(anchoFinal, altoFinal, { fit: 'fill' });

    if (desenfoque > 0) {
      fondo = fondo.blur(Math.max(0.3, Math.min(desenfoque, 1000)));
    }

    await fondo
      .composite([{ input: frente, gravity: 'center' }])
      .flatten({ background: FONDO_BLANCO })
      .jpeg({ quality: calidad })
      .toFile(urlImagenFinal);
  } catch (error) {
    throw new Error(`Error al procesar la imagen ${urlImagen}: ${error.message}`);
  }
}

/**
 * Normaliza una imagen a formato cuadrado con fondo blanco.
 * El tamaño del cuadrado será el lado más grande de la imagen original.
 * @param {string} urlImagen Ruta de la imagen de entrada.
 * @param {string} urlImagenFinal Ruta de la imagen de salida.
 * @param {number} [calidad=80] Calidad de la compresión JPG (0-100).
 */
async function normalizaFotoCuadradaFondoBlanco(urlImagen, urlImagenFinal, calidad = 80) {
  try {
    const meta = await sharp(urlImagen, SHARP_OPTS).metadata();
    const { ancho, alto } = dimensionesEfectivas(meta);
    const ladoMasLargo = Math.max(ancho, alto);

    await sharp(urlImagen, SHARP_OPTS)
      .rotate()
      .resize(ladoMasLargo, ladoMasLargo, {
        fit: 'contain',
        background: { ...FONDO_BLANCO, alpha: 1 }
      })
      .flatten({ background: FONDO_BLANCO })
      .jpeg({ quality: calidad })
      .toFile(urlImagenFinal);
  } catch (error) {
    throw new Error(`Error al procesar la imagen con fondo blanco ${urlImagen}: ${error.message}`);
  }
}

/**
 * Convierte una imagen (usualmente PNG) a formato JPG rellenando transparencia con blanco.
 * @param {string} urlImagen Ruta de la imagen de entrada.
 * @param {string} urlImagenFinal Ruta de la imagen de salida.
 * @param {number} [calidad=80] Calidad de la compresión JPG (0-100).
 */
async function convertirPngAJpg(urlImagen, urlImagenFinal, calidad = 80) {
  try {
    await sharp(urlImagen, SHARP_OPTS)
      .rotate()
      .flatten({ background: FONDO_BLANCO })
      .jpeg({ quality: calidad })
      .toFile(urlImagenFinal);
  } catch (error) {
    throw new Error(`Error al convertir imagen a JPG ${urlImagen}: ${error.message}`);
  }
}

/**
 * Redimensiona una imagen proporcionalmente sin superar un ancho y alto máximos.
 * Si la imagen ya es menor o igual a los límites, mantiene sus dimensiones originales.
 * @param {string} urlImagen Ruta de la imagen de entrada.
 * @param {string | ((orientacion: 'Landscape' | 'Portrait' | 'Square') => string)} urlImagenFinal Ruta de salida o función que la resuelve según la orientación.
 * @param {number} [maxAncho=1920] Ancho máximo permitido en píxeles.
 * @param {number} [maxAlto=1920] Alto máximo permitido en píxeles.
 * @param {number} [calidad=80] Calidad de la compresión JPG (0-100).
 * @returns {Promise<{orientacion: 'Landscape' | 'Portrait' | 'Square', rutaSalida: string, ancho: number, alto: number}>}
 */
async function redimensionarProporcional(urlImagen, urlImagenFinal, maxAncho = 1920, maxAlto = 1920, calidad = 80) {
  try {
    const imagen = sharp(urlImagen, SHARP_OPTS).rotate();
    const meta = await imagen.metadata();
    const { ancho, alto } = dimensionesEfectivas(meta);
    const orientacion = clasificarOrientacion(ancho, alto);

    let pipeline = imagen;
    if (ancho > maxAncho || alto > maxAlto) {
      pipeline = pipeline.resize(maxAncho, maxAlto, {
        fit: 'inside',
        withoutEnlargement: true
      });
    }

    const destino = typeof urlImagenFinal === 'function'
      ? urlImagenFinal(orientacion)
      : urlImagenFinal;

    const info = await pipeline
      .flatten({ background: FONDO_BLANCO })
      .jpeg({ quality: calidad })
      .toFile(destino);

    return {
      orientacion,
      rutaSalida: destino,
      ancho: info.width,
      alto: info.height
    };
  } catch (error) {
    throw new Error(`Error al redimensionar la imagen ${urlImagen}: ${error.message}`);
  }
}

module.exports = {
  normalizaFoto,
  normalizaFotoCuadradaFondoBlanco,
  convertirPngAJpg,
  redimensionarProporcional,
  clasificarOrientacion,
};
