const Jimp = require('jimp')

/**
 * Normaliza una imagen a un formato específico (ancho x alto).
 * Crea un fondo con la imagen original desenfocada y la centra.
 * Todo el proceso se realiza en memoria para mayor eficiencia.
 * @param {string} urlImagen Ruta de la imagen de entrada.
 * @param {string} urlImagenFinal Ruta de la imagen de salida.
 * @param {number} desenfoque Nivel de desenfoque para el fondo (0-100).
 * @param {number} [ancho=null] Ancho en píxeles de la imagen final. Si es null, usa el original.
 * @param {number} [alto=null] Alto en píxeles de la imagen final. Si es null, usa el original.
 * @param {number} calidad Calidad de la compresión JPG (0-100).
 */
async function normalizaFoto(urlImagen, urlImagenFinal, desenfoque = 40, ancho = null, alto = null, calidad = 80) {
  try {
    // 1. Lee la imagen original una sola vez, manejando el cambio de API en Jimp v1
    const jimpInstance = Jimp.default || Jimp;
    const imagenOriginal = await jimpInstance.read(urlImagen);

    // Si no se proporcionan dimensiones, usar las originales
    const anchoFinal = ancho || imagenOriginal.getWidth();
    const altoFinal = alto || imagenOriginal.getHeight();

    // 2. Clona la imagen original para crear el fondo
    const fondo = imagenOriginal.clone();

    // 3. Procesa el fondo: desenfoque y redimensión al tamaño objetivo
    // Al hacer resize directo a (anchoFinal, altoFinal), la imagen se estira para cubrir todo el lienzo,
    // lo cual es deseable para el efecto de fondo desenfocado.
    fondo.blur(desenfoque);
    fondo.resize(anchoFinal, altoFinal);

    // 4. Redimensiona la imagen original para que quepa dentro del nuevo lienzo (contain)
    // manteniendo su relación de aspecto.
    imagenOriginal.scaleToFit(anchoFinal, altoFinal);

    // 5. Superpone la imagen original centrada sobre el fondo
    const x = (anchoFinal - imagenOriginal.getWidth()) / 2;
    const y = (altoFinal - imagenOriginal.getHeight()) / 2;
    fondo.composite(imagenOriginal, x, y);

    // 6. Ajusta la calidad de la imagen final
    fondo.quality(calidad);

    // 7. Escribe el archivo final una sola vez
    await fondo.writeAsync(urlImagenFinal);

  } catch (error) {
    // Si algo falla, lanza el error para que sea capturado en app.js
    throw new Error(`Error al procesar la imagen ${urlImagen}: ${error.message}`);
  }
}

/**
 * Normaliza una imagen a formato cuadrado con fondo blanco.
 * El tamaño del cuadrado será el lado más grande de la imagen original.
 * @param {string} urlImagen Ruta de la imagen de entrada.
 * @param {string} urlImagenFinal Ruta de la imagen de salida.
 * @param {number} calidad Calidad de la compresión JPG (0-100).
 */
async function normalizaFotoCuadradaFondoBlanco(urlImagen, urlImagenFinal, calidad = 80) {
  try {
    const jimpInstance = Jimp.default || Jimp;
    const imagenOriginal = await jimpInstance.read(urlImagen);

    const ancho = imagenOriginal.getWidth();
    const alto = imagenOriginal.getHeight();
    const ladoMasLargo = Math.max(ancho, alto);

    // Crear un nuevo lienzo cuadrado blanco (0xFFFFFFFF = blanco opaco)
    const fondo = new jimpInstance(ladoMasLargo, ladoMasLargo, 0xFFFFFFFF);

    // Superponer la imagen original centrada
    const x = (ladoMasLargo - ancho) / 2;
    const y = (ladoMasLargo - alto) / 2;
    fondo.composite(imagenOriginal, x, y);

    // Ajusta la calidad de la imagen final
    fondo.quality(calidad);

    // Escribe el archivo final
    await fondo.writeAsync(urlImagenFinal);

  } catch (error) {
    throw new Error(`Error al procesar la imagen con fondo blanco ${urlImagen}: ${error.message}`);
  }
}

/**
 * Convierte una imagen (usualmente PNG) a formato JPG.
 * @param {string} urlImagen Ruta de la imagen de entrada.
 * @param {string} urlImagenFinal Ruta de la imagen de salida.
 * @param {number} calidad Calidad de la compresión JPG (0-100).
 */
async function convertirPngAJpg(urlImagen, urlImagenFinal, calidad = 80) {
  try {
    const jimpInstance = Jimp.default || Jimp;
    const imagen = await jimpInstance.read(urlImagen);

    // Creamos un fondo blanco por si la imagen original tiene transparencias
    const fondoBlanco = new jimpInstance(imagen.getWidth(), imagen.getHeight(), 0xFFFFFFFF);
    fondoBlanco.composite(imagen, 0, 0);

    fondoBlanco.quality(calidad);
    await fondoBlanco.writeAsync(urlImagenFinal);
  } catch (error) {
    throw new Error(`Error al convertir imagen a JPG ${urlImagen}: ${error.message}`);
  }
}

/**
 * Redimensiona una imagen proporcionalmente sin superar un ancho y alto máximos.
 * Si la imagen ya es menor o igual a los límites, mantiene sus dimensiones originales.
 * @param {string} urlImagen Ruta de la imagen de entrada.
 * @param {string} urlImagenFinal Ruta de la imagen de salida.
 * @param {number} [maxAncho=1920] Ancho máximo permitido en píxeles.
 * @param {number} [maxAlto=1920] Alto máximo permitido en píxeles.
 * @param {number} [calidad=80] Calidad de la compresión JPG (0-100).
 */
async function redimensionarProporcional(urlImagen, urlImagenFinal, maxAncho = 1920, maxAlto = 1920, calidad = 80) {
  try {
    const jimpInstance = Jimp.default || Jimp;
    const imagen = await jimpInstance.read(urlImagen);

    const ancho = imagen.getWidth();
    const alto = imagen.getHeight();

    if (ancho > maxAncho || alto > maxAlto) {
      imagen.scaleToFit(maxAncho, maxAlto);
    }

    // Fondo blanco por si la imagen original tiene transparencia al guardar en JPG
    imagen.background(0xFFFFFFFF);
    imagen.quality(calidad);
    await imagen.writeAsync(urlImagenFinal);
  } catch (error) {
    throw new Error(`Error al redimensionar la imagen ${urlImagen}: ${error.message}`);
  }
}

module.exports = {
  normalizaFoto,
  normalizaFotoCuadradaFondoBlanco,
  convertirPngAJpg,
  redimensionarProporcional,
}
