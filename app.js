#!/usr/bin/env bun
const yargs = require('yargs/yargs');
const { hideBin } = require('yargs/helpers');
const path = require('path');
const fs = require('fs/promises');
const os = require('os');
const {
  normalizaFoto,
  normalizaFotoCuadradaFondoBlanco,
  convertirPngAJpg,
  redimensionarProporcional
} = require('./imagenFunciones');

function renderBarraProgreso(actual, total, ancho = 25) {
  const proporcion = total > 0 ? actual / total : 1;
  const llenos = Math.round(proporcion * ancho);
  const vacios = ancho - llenos;
  const porcentaje = Math.round(proporcion * 100);
  return `[${'█'.repeat(llenos)}${'░'.repeat(vacios)}] ${actual}/${total} (${porcentaje}%)`;
}

async function archivoValidoExiste(ruta) {
  try {
    const st = await fs.stat(ruta);
    return st.isFile() && st.size > 0;
  } catch {
    return false;
  }
}

async function yaProcesada(outputDir, nombreSalida, usaOrientaciones) {
  if (!usaOrientaciones) {
    return archivoValidoExiste(path.join(outputDir, nombreSalida));
  }
  for (const sub of ['Landscape', 'Portrait', 'Square']) {
    if (await archivoValidoExiste(path.join(outputDir, sub, nombreSalida))) {
      return true;
    }
  }
  return false;
}

async function buscarImagenesRecursivo(dir, outputDirAbs, soloPng = false) {
  const entradas = await fs.readdir(dir, { withFileTypes: true });
  const resultados = [];
  const patron = soloPng ? /\.png$/i : /\.(jpg|jpeg|png|webp|gif|tiff|avif)$/i;

  for (const entrada of entradas) {
    const rutaCompleta = path.join(dir, entrada.name);
    if (entrada.isDirectory()) {
      if (path.resolve(rutaCompleta) === outputDirAbs) continue;
      const subResultados = await buscarImagenesRecursivo(rutaCompleta, outputDirAbs, soloPng);
      resultados.push(...subResultados);
    } else if (entrada.isFile() && patron.test(entrada.name)) {
      resultados.push(rutaCompleta);
    }
  }

  return resultados;
}

// Función asíncrona principal
async function main() {
  try {
    // Configura los argumentos de la línea de comandos usando yargs
    const argv = yargs(hideBin(process.argv))
      .usage('Usage: $0 --input <file_or_dir> [options]')
      .option('i', {
        alias: 'input',
        demandOption: true,
        describe: 'Ruta del archivo o directorio de entrada (incluye subcarpetas)',
        type: 'string'
      })
      .option('o', {
        alias: 'output',
        describe: 'Ruta del archivo o directorio de salida',
        type: 'string'
      })
      .option('s', {
        alias: 'size',
        describe: 'Tamaño del lado (para formato cuadrado). Ignorado si se usan -w y -h.',
        type: 'number'
      })
      .option('w', {
        alias: 'width',
        describe: 'Ancho final en píxeles',
        type: 'number'
      })
      .option('H', {
        alias: 'height',
        describe: 'Alto final en píxeles',
        type: 'number'
      })
      .option('c', {
        alias: 'compression',
        default: 80,
        describe: 'Calidad de la compresión JPG (0-100)',
        type: 'number'
      })
      .option('b', {
        alias: 'blur',
        default: 40,
        describe: 'Nivel de desenfoque para el fondo (0-100)',
        type: 'number'
      })
      .option('W', {
        alias: 'white',
        default: false,
        describe: 'Usar fondo blanco sólido en lugar de desenfocado (ignora size/width/height y usa el lado más largo)',
        type: 'boolean'
      })
      .option('P', {
        alias: 'convert',
        default: false,
        describe: 'Solo convertir PNG a JPG (sin redimensionar)',
        type: 'boolean'
      })
      .option('m', {
        alias: 'max-size',
        describe: 'Redimensiona por lotes manteniendo proporción hasta un máximo (defecto 1920px) y separa en Landscape, Portrait y Square. Solo directorios.',
        coerce: (val) => {
          if (val === true || val === '') return 1920;
          const num = Number(val);
          if (!Number.isFinite(num) || num <= 0) {
            throw new Error('El valor de --max-size (-m) debe ser un número positivo.');
          }
          return num;
        }
      })
      .help('h')
      .alias('h', 'help')
      .argv;

    const inputPath = argv.input;
    const { blur, size, compression, width, height, white, convert, maxSize } = argv;
    
    // Determinar dimensiones finales
    // Si se especifican width o height, se usan esos. Si se usa size, se usa para los faltantes.
    // Si no se especifica nada, se pasan como undefined para usar el tamaño original.
    const finalWidth = width || size;
    const finalHeight = height || size;
    const dimensionLog = (finalWidth && finalHeight) ? `${finalWidth}x${finalHeight}px` : 'Original';

    const stats = await fs.stat(inputPath);

    if (stats.isDirectory()) {
      // --- LÓGICA PARA PROCESAMIENTO POR LOTES ---
      console.log(`🔍 Procesando directorio (incluyendo subcarpetas): ${inputPath}`);
      const outputDir = argv.output || 'output'; // Directorio de salida por defecto
      const outputDirAbs = path.resolve(outputDir);
      await fs.mkdir(outputDir, { recursive: true });

      const imageFiles = await buscarImagenesRecursivo(inputPath, outputDirAbs, convert);

      if (imageFiles.length === 0) {
        console.log('🤷 No se encontraron imágenes válidas en el directorio ni en sus subcarpetas.');
        return;
      }

      // Contar nombres base para evitar colisiones entre subcarpetas
      const conteoNombres = new Map();
      for (const ruta of imageFiles) {
        const base = path.parse(ruta).name.toLowerCase();
        conteoNombres.set(base, (conteoNombres.get(base) || 0) + 1);
      }

      const total = imageFiles.length;
      let procesadas = 0;
      let salteadas = 0;
      let errores = 0;
      const usaOrientaciones = Boolean(maxSize && !convert);
      const esTTY = Boolean(process.stdout.isTTY);

      const actualizarBarra = () => {
        const barra = renderBarraProgreso(procesadas, total);
        if (esTTY) {
          process.stdout.write(`\r${barra}`);
        } else if (procesadas === total) {
          console.log(barra);
        }
      };

      console.log(`🖼️  Se encontraron ${total} imágenes. Procesando...`);

      if (usaOrientaciones) {
        await Promise.all([
          fs.mkdir(path.join(outputDir, 'Landscape'), { recursive: true }),
          fs.mkdir(path.join(outputDir, 'Portrait'), { recursive: true }),
          fs.mkdir(path.join(outputDir, 'Square'), { recursive: true })
        ]);
      }

      if (esTTY) actualizarBarra();

      const concurrencia = Math.max(4, Math.min(os.cpus().length, 8));
      let indice = 0;
      const procesarSiguiente = async () => {
        while (indice < total) {
          const inputFile = imageFiles[indice++];
          const parsed = path.parse(inputFile);
          const sufijo = convert ? '.jpg' : '_procesada.jpg';
          const duplicado = conteoNombres.get(parsed.name.toLowerCase()) > 1;
          const relDir = path.relative(inputPath, parsed.dir);
          const prefijo = duplicado && relDir ? `${relDir.replace(/[\\/]+/g, '_')}_` : '';
          const nombreSalida = `${prefijo}${parsed.name}${sufijo}`;
          const outputFile = path.join(outputDir, nombreSalida);

          try {
            if (await yaProcesada(outputDir, nombreSalida, usaOrientaciones)) {
              salteadas++;
              procesadas++;
              actualizarBarra();
              continue;
            }

            if (convert) {
              await convertirPngAJpg(inputFile, outputFile, compression);
            } else if (maxSize) {
              const maxAncho = width || maxSize;
              const maxAlto = height || maxSize;
              await redimensionarProporcional(
                inputFile,
                (orientacion) => path.join(outputDir, orientacion, nombreSalida),
                maxAncho,
                maxAlto,
                compression
              );
            } else if (white) {
              await normalizaFotoCuadradaFondoBlanco(inputFile, outputFile, compression);
            } else {
              await normalizaFoto(inputFile, outputFile, blur, finalWidth, finalHeight, compression);
            }
            procesadas++;
            actualizarBarra();
          } catch (err) {
            errores++;
            procesadas++;
            if (esTTY) process.stdout.write('\r\x1b[K');
            console.error(`  ✗ Error con ${path.relative(inputPath, inputFile)}: ${err.message}`);
            actualizarBarra();
          }
        }
      };

      const workers = Array.from({ length: Math.min(concurrencia, total) }, () => procesarSiguiente());
      await Promise.all(workers);
      if (esTTY) process.stdout.write('\n');
      const nuevas = total - errores - salteadas;
      const detalles = [`${nuevas} procesadas`];
      if (salteadas > 0) detalles.push(`${salteadas} salteadas`);
      if (errores > 0) detalles.push(`${errores} con error`);
      console.log(`✅ Proceso por lotes completado (${detalles.join(', ')} de ${total}). Las imágenes se guardaron en: ${outputDir}`);

    } else if (stats.isFile()) {
      // --- LÓGICA PARA ARCHIVO ÚNICO ---
      if (maxSize) {
        throw new Error('La opción --max-size (-m) solo está disponible para procesamiento por lotes (directorios).');
      }
      const outputFile = argv.output || (() => {
        const parsedPath = path.parse(inputPath);
        return path.join(parsedPath.dir, `${parsedPath.name}${convert ? '.jpg' : '_final' + parsedPath.ext}`);
      })();

      if (convert) {
        console.log(`🖼️  Convirtiendo archivo a JPG: ${inputPath}...`);
        await convertirPngAJpg(inputPath, outputFile, compression);
      } else if (white) {
        console.log(`🖼️  Procesando archivo con fondo blanco: ${inputPath}...`);
        await normalizaFotoCuadradaFondoBlanco(inputPath, outputFile, compression);
      } else {
        console.log(`🖼️  Procesando archivo: ${inputPath} a ${dimensionLog}...`);
        await normalizaFoto(inputPath, outputFile, blur, finalWidth, finalHeight, compression);
      }
      console.log(`✅ Proceso completado. Imagen guardada en: ${outputFile}`);
    
    } else {
        throw new Error(`La ruta de entrada no es un archivo ni un directorio válido.`);
    }

  } catch (error) {
    process.exitCode = 1;
    if (error.code === 'ENOENT') {
        console.error(`❌ Error: La ruta de entrada '${error.path}' no existe.`);
    } else {
        console.error('❌ Error inesperado:', error.message);
    }
  }
}

// Llama a la función principal
main();