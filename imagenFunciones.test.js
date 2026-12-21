const {
  normalizaFoto,
  normalizaFotoCuadradaFondoBlanco,
  convertirPngAJpg,
  redimensionarProporcional,
  clasificarOrientacion
} = require('./imagenFunciones');
const fs = require('fs/promises');
const path = require('path');
const { execFileSync } = require('child_process');
const sharp = require('sharp');

// Directorio para los archivos de prueba
const testDir = path.join(__dirname, 'test-assets');
const inputPath = path.join(testDir, 'test-image.png');
const inputPngPath = path.join(testDir, 'test-transparency.png');
const outputPath = path.join(testDir, 'test-output.jpg');
const outputRectPath = path.join(testDir, 'test-output-rect.jpg');
const outputWhitePath = path.join(testDir, 'test-output-white.jpg');
const outputConvertPath = path.join(testDir, 'test-output-convert.jpg');

async function crearImagen(ruta, width, height, background) {
  await sharp({
    create: {
      width,
      height,
      channels: 4,
      background
    }
  })
    .toFile(ruta);
}

async function leerPixel(ruta, x, y) {
  const { data, info } = await sharp(ruta).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const offset = (y * info.width + x) * info.channels;
  return {
    r: data[offset],
    g: data[offset + 1],
    b: data[offset + 2],
    a: data[offset + 3]
  };
}

describe('imagenFunciones', () => {
  beforeAll(async () => {
    await fs.mkdir(testDir, { recursive: true });

    // Crea una imagen simple (20x40) roja
    await crearImagen(inputPath, 20, 40, { r: 255, g: 0, b: 0, alpha: 1 });

    // Crea una imagen 50x50 transparente con un cuadrado rojo en el centro
    const centroRojo = await sharp({
      create: { width: 10, height: 10, channels: 4, background: { r: 255, g: 0, b: 0, alpha: 1 } }
    }).png().toBuffer();

    await sharp({
      create: { width: 50, height: 50, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } }
    })
      .composite([{ input: centroRojo, left: 20, top: 20 }])
      .png()
      .toFile(inputPngPath);
  });

  afterAll(async () => {
    await fs.rm(testDir, { recursive: true, force: true });
  });

  describe('normalizaFoto', () => {
    test('debería crear una imagen cuadrada con las dimensiones correctas', async () => {
      const size = 200;
      await normalizaFoto(inputPath, outputPath, 50, size, size, 90);

      const stats = await fs.stat(outputPath);
      expect(stats.isFile()).toBe(true);

      const meta = await sharp(outputPath).metadata();
      expect(meta.width).toBe(size);
      expect(meta.height).toBe(size);
    });

    test('debería crear una imagen rectangular con las dimensiones correctas', async () => {
      const width = 300;
      const height = 150;
      await normalizaFoto(inputPath, outputRectPath, 50, width, height, 90);

      const stats = await fs.stat(outputRectPath);
      expect(stats.isFile()).toBe(true);

      const meta = await sharp(outputRectPath).metadata();
      expect(meta.width).toBe(width);
      expect(meta.height).toBe(height);
    });

    test('debería usar las dimensiones originales si no se proporcionan ancho ni alto', async () => {
      await normalizaFoto(inputPath, outputPath, 10, null, null, 90);

      const meta = await sharp(outputPath).metadata();
      expect(meta.width).toBe(20);
      expect(meta.height).toBe(40);
    });

    test('debería lanzar un error si el archivo de entrada no existe', async () => {
      const nonExistentInput = path.join(testDir, 'no-existe.png');
      await expect(
        normalizaFoto(nonExistentInput, outputPath, 40, null, null, 80)
      ).rejects.toThrow();
    });
  });

  describe('normalizaFotoCuadradaFondoBlanco', () => {
    test('debería crear una imagen cuadrada con fondo blanco basada en el lado más largo', async () => {
      await normalizaFotoCuadradaFondoBlanco(inputPath, outputWhitePath, 90);

      const stats = await fs.stat(outputWhitePath);
      expect(stats.isFile()).toBe(true);

      const meta = await sharp(outputWhitePath).metadata();
      expect(meta.width).toBe(40);
      expect(meta.height).toBe(40);

      const esquina = await leerPixel(outputWhitePath, 0, 0);
      expect(esquina.r).toBeGreaterThan(250);
      expect(esquina.g).toBeGreaterThan(250);
      expect(esquina.b).toBeGreaterThan(250);
    });
  });

  describe('convertirPngAJpg', () => {
    test('debería convertir una imagen PNG a JPG y rellenar transparencia con blanco', async () => {
      await convertirPngAJpg(inputPngPath, outputConvertPath, 90);

      const stats = await fs.stat(outputConvertPath);
      expect(stats.isFile()).toBe(true);

      const esquina = await leerPixel(outputConvertPath, 0, 0);
      expect(esquina.r).toBeGreaterThan(250);
      expect(esquina.g).toBeGreaterThan(250);
      expect(esquina.b).toBeGreaterThan(250);

      const centro = await leerPixel(outputConvertPath, 25, 25);
      expect(centro.a).toBe(255);
      expect(centro.r).toBeGreaterThan(200);
      expect(centro.g).toBeLessThan(100);
      expect(centro.b).toBeLessThan(100);
    });
  });

  describe('redimensionarProporcional', () => {
    test('debería reducir proporcionalmente una imagen que supera el ancho máximo (1920px por defecto)', async () => {
      const inputWide = path.join(testDir, 'wide.jpg');
      const outputWide = path.join(testDir, 'wide-out.jpg');

      await crearImagen(inputWide, 2000, 50, { r: 0, g: 0, b: 255, alpha: 1 });
      await redimensionarProporcional(inputWide, outputWide);

      const meta = await sharp(outputWide).metadata();
      expect(meta.width).toBe(1920);
      expect(meta.height).toBe(48);
    });

    test('debería reducir proporcionalmente una imagen que supera el alto máximo (1920px por defecto)', async () => {
      const inputTall = path.join(testDir, 'tall.jpg');
      const outputTall = path.join(testDir, 'tall-out.jpg');

      await crearImagen(inputTall, 50, 2000, { r: 0, g: 255, b: 0, alpha: 1 });
      await redimensionarProporcional(inputTall, outputTall);

      const meta = await sharp(outputTall).metadata();
      expect(meta.width).toBe(48);
      expect(meta.height).toBe(1920);
    });

    test('no debería agrandar una imagen menor al máximo', async () => {
      const outputSmall = path.join(testDir, 'small-out.jpg');

      const resultado = await redimensionarProporcional(inputPath, outputSmall);

      const meta = await sharp(outputSmall).metadata();
      expect(meta.width).toBe(20);
      expect(meta.height).toBe(40);
      expect(resultado.orientacion).toBe('Portrait');
    });

    test('debería clasificar correctamente Landscape, Portrait y Square', () => {
      expect(clasificarOrientacion(1920, 1080)).toBe('Landscape');
      expect(clasificarOrientacion(1080, 1920)).toBe('Portrait');
      expect(clasificarOrientacion(1000, 1000)).toBe('Square');
    });

    test('debería separar por lotes en carpetas Landscape, Portrait y Square con -m', async () => {
      const batchIn = path.join(testDir, 'batch-in');
      const batchOut = path.join(testDir, 'batch-out');
      await fs.mkdir(batchIn, { recursive: true });

      await crearImagen(path.join(batchIn, 'horiz.jpg'), 200, 100, { r: 255, g: 0, b: 0, alpha: 1 });
      await crearImagen(path.join(batchIn, 'vert.jpg'), 100, 200, { r: 0, g: 255, b: 0, alpha: 1 });
      await crearImagen(path.join(batchIn, 'cuad.jpg'), 150, 150, { r: 0, g: 0, b: 255, alpha: 1 });

      const salida = execFileSync('bun', [path.join(__dirname, 'app.js'), '-i', batchIn, '-o', batchOut, '-m', '100'], { encoding: 'utf8' });
      expect(salida).toContain('[█████████████████████████] 3/3 (100%)');

      const landMeta = await sharp(path.join(batchOut, 'Landscape', 'horiz_procesada.jpg')).metadata();
      expect(landMeta.width).toBe(100);
      expect(landMeta.height).toBe(50);

      const portMeta = await sharp(path.join(batchOut, 'Portrait', 'vert_procesada.jpg')).metadata();
      expect(portMeta.width).toBe(50);
      expect(portMeta.height).toBe(100);

      const sqMeta = await sharp(path.join(batchOut, 'Square', 'cuad_procesada.jpg')).metadata();
      expect(sqMeta.width).toBe(100);
      expect(sqMeta.height).toBe(100);
    });

    test('debería buscar imágenes recursivamente en subcarpetas sin pisar nombres repetidos', async () => {
      const recIn = path.join(testDir, 'rec-in');
      const subA = path.join(recIn, 'subA');
      const subB = path.join(recIn, 'subB', 'anidada');
      const recOut = path.join(recIn, 'salida-interna');
      await fs.mkdir(subA, { recursive: true });
      await fs.mkdir(subB, { recursive: true });

      await crearImagen(path.join(subA, 'foto.jpg'), 200, 100, { r: 255, g: 0, b: 0, alpha: 1 });
      await crearImagen(path.join(subB, 'foto.jpg'), 200, 100, { r: 0, g: 255, b: 0, alpha: 1 });
      await crearImagen(path.join(subB, 'unica.jpg'), 100, 100, { r: 0, g: 0, b: 255, alpha: 1 });

      const salida = execFileSync('bun', [path.join(__dirname, 'app.js'), '-i', recIn, '-o', recOut, '-m', '100'], { encoding: 'utf8' });
      expect(salida).toContain('3/3 (100%)');

      const metaA = await sharp(path.join(recOut, 'Landscape', 'subA_foto_procesada.jpg')).metadata();
      expect(metaA.width).toBe(100);

      const metaB = await sharp(path.join(recOut, 'Landscape', 'subB_anidada_foto_procesada.jpg')).metadata();
      expect(metaB.width).toBe(100);

      const metaUnica = await sharp(path.join(recOut, 'Square', 'unica_procesada.jpg')).metadata();
      expect(metaUnica.width).toBe(100);
    });

    test('debería saltear imágenes ya procesadas y reprocesar archivos vacíos de 0 bytes', async () => {
      const resumeIn = path.join(testDir, 'resume-in');
      const resumeOut = path.join(testDir, 'resume-out');
      await fs.mkdir(resumeIn, { recursive: true });

      await crearImagen(path.join(resumeIn, 'a.jpg'), 200, 100, { r: 255, g: 0, b: 0, alpha: 1 });
      await crearImagen(path.join(resumeIn, 'b.jpg'), 100, 200, { r: 0, g: 255, b: 0, alpha: 1 });

      execFileSync('bun', [path.join(__dirname, 'app.js'), '-i', resumeIn, '-o', resumeOut, '-m', '100']);

      const rutaA = path.join(resumeOut, 'Landscape', 'a_procesada.jpg');
      const rutaB = path.join(resumeOut, 'Portrait', 'b_procesada.jpg');

      await fs.writeFile(rutaB, '');
      const statAAntes = await fs.stat(rutaA);

      const salida = execFileSync('bun', [path.join(__dirname, 'app.js'), '-i', resumeIn, '-o', resumeOut, '-m', '100'], { encoding: 'utf8' });
      expect(salida).toContain('1 procesadas, 1 salteadas de 2');

      const statADespues = await fs.stat(rutaA);
      expect(statADespues.mtimeMs).toBe(statAAntes.mtimeMs);

      const metaB = await sharp(rutaB).metadata();
      expect(metaB.width).toBe(50);
      expect(metaB.height).toBe(100);
    });
  });
});
