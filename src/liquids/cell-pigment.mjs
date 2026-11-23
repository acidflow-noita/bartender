import ice from './ice-pigments.json' with {type: 'json'};
import {packedMaterialColor, textureOffset} from './materials.mjs';

// Original ice.png samples, before an 8-bit canvas premultiplies their alpha.
const iceTexture = {
  width: ice.rows[0].length, height: ice.rows.length,
  pixels: Uint32Array.from(ice.rows.flat(), index => ice.palette[index]),
};

export function exactMaterialTexture(material) {
  const graphics = material?.graphics;
  return graphics?.texture_file === 'data/materials_gfx/ice.png' && !graphics.normal_mapped ? iceTexture : null;
}

export function basePigmentSampler(materials, width) {
  const colors = materials.map(material => packedMaterialColor(material?.graphics?.color, 0xffc0c0c0));
  const textures = materials.map(exactMaterialTexture);
  return (id, origin) => {
    const texture = textures[id];
    if (!texture) return colors[id];
    const x = origin % width, y = Math.floor(origin / width);
    const at = textureOffset(x, y, texture.width, texture.height, materials[id].graphics.randomize_colors);
    return texture.pixels[at / 4];
  };
}
