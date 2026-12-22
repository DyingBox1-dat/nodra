// Detector de capturas: propone qué es cada zona de una pantalla.
export * from './detection/regions';
export {
  commonest,
  contrast,
  dominant,
  fitPlane,
  rgb,
  type Picture,
  type Point,
} from './detection/pixels';
export { detect } from './detection/detect';
export { applyText, textIn, type ReadLine } from './detection/text';
export { fromSheet, sheetOf, type Sheet } from './detection/sheet';
