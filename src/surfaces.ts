// Shared by the texture packer and the loader. Tile order belongs to this version of the sheet.
export const SURFACE_SHEET = 'surfaces-v1';
export const TILE_SIZE = 384, COLUMNS = 4;
export const SURFACES = [
  'asphalt_02_diff', 'asphalt_02_nor_gl', 'granite_tile_03_diff', 'granite_tile_03_nor_gl',
  'leafy_grass_diff', 'grey_plaster_02_diff', 'white_sandstone_blocks_02_diff', 'bark_platanus_diff',
];
export const tileOrigin = (i: number) => [i % COLUMNS * TILE_SIZE, Math.floor(i / COLUMNS) * TILE_SIZE] as const;
