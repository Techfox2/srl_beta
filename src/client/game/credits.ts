/** Who made what is not ours. The same list, with file names, is in CREDITS.md; a test keeps the two in step. */
import { el } from "../ui/dom.ts";

/** Photos in the phone feed: file, title, photographer, page. All CC BY 2.0, cropped and made smaller. */
export const PHOTOS: readonly (readonly [string, string, string, string])[] = [
  ["fair", "La Nef du grand palais (paris)", "Clément Chéné", "https://www.flickr.com/photos/clementchene/4338213658"],
  ["pigeons", "Pigeons are lovers too", "Steve Browne & John Verkleir", "https://www.flickr.com/photos/proxyindian/5159262674"],
  ["box", "A Cat In The Box", "edera", "https://www.flickr.com/photos/edera/4315340897"],
  ["fridge", "we have a new freezer", "woodleywonderworks", "https://www.flickr.com/photos/wwworks/9233825265"],
  ["lake", "Crater Lake", "meowrer", "https://www.flickr.com/photos/meowrer/5412785010"],
  ["scream", "Satisfied Spooky", "rochelle hartman", "https://www.flickr.com/photos/tinfoilraccoon/6020332300"],
  ["soup", "5thMarch2011", "Phalinn Ooi", "https://www.flickr.com/photos/phalinn/5502014439"],
  ["desk", "Circulation desk", "Bonner Springs Library", "https://www.flickr.com/photos/bonnerlibrary/3619639851"],
  ["a-gull", "Ring Billed Gull 2", "Amy", "https://www.flickr.com/photos/shouldbecleaning/118405982"],
  ["a-light", "green chem-lite painting", "diveofficer", "https://www.flickr.com/photos/diveofficer/3201605265"],
  ["a-kitten", "Santa Cruz 5", "Alisha Vargas", "https://www.flickr.com/photos/alishav/3273721156"],
  ["a-candle", "Philips Candlelight", "DigitPedia Gadgets", "https://www.flickr.com/photos/digitpedia/4571246081"],
  ["a-greens", "Asparagus Soup", "Maggie Hoffman", "https://www.flickr.com/photos/maggiejane/3489630135"],
  ["a-wing", "Bye munich.. :( see you again in Christmas?", "netwalkerz_net", "https://www.flickr.com/photos/netwalkerz/2921967777"],
  ["a-lamp", "Stained glass lamp", "Zinnia Jones", "https://www.flickr.com/photos/zjemptv/4433520073"],
  ["a-wren", "Singing Wren", "Jonathan Kershaw", "https://www.flickr.com/photos/tattooed-hippy/18316590783"],
];
const PARTS: readonly (readonly [string, string, string])[] = [
  ["3D in the browser: three.js", "three.js authors, MIT licence", "https://github.com/mrdoob/three.js"],
  ["Faces, hair, and the clothes of the spectators", "MakeHuman and its community, CC0", "https://static.makehumancommunity.org"],
  ["Voices, all machine-made with Supertonic 3", "Supertone, OpenRAIL-M", "https://huggingface.co/Supertone/supertonic-3"],
  ["Archivo, the headlines", "Omnibus-Type, SIL Open Font License", "https://github.com/Omnibus-Type/Archivo"],
  ["Martian Mono, the Steward's hand", "Evil Martians, SIL Open Font License", "https://github.com/evilmartians/mono"],
];
/** Where the real circuits come from. The long form of the terrain credits is what their owners ask for. */
export const MAPS: readonly (readonly [string, string, string])[] = [
  ["Roads, circuits, houses, woods and water", "© OpenStreetMap contributors, Overture Maps Foundation, Open Database License", "https://www.openstreetmap.org/copyright"],
  ["More house outlines", "Microsoft ML Buildings and Google Open Buildings, Open Database License. Esri Community Maps contributors, CC BY 4.0", "https://overturemaps.org"],
  ["Houses in Macau and Suzuka", "Qian Shi, Jiajun Zhu, Zhengyu Liu, Haonan Guo, Song Gao, Mengxi Liu, Zihong Liu, Xiaoping Liu, CC BY 4.0", "https://zenodo.org/records/8174931"],
  ["What covers the ground", "© ESA WorldCover project, contains modified Copernicus Sentinel data processed by the ESA WorldCover consortium, CC BY 4.0", "https://esa-worldcover.org"],
  ["Hills and valleys: Terrain Tiles by Mapzen", "Europe terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers. Austria terrain data © offene Daten Österreichs - Digitales Geländemodell (DGM) Österreich. United Kingdom terrain data © Environment Agency copyright and/or database right 2015, all rights reserved. Australia terrain data © Commonwealth of Australia (Geoscience Australia) 2017. United States 3DEP (formerly NED) and global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey. Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration.", "https://registry.opendata.aws/terrain-tiles/"],
];
const link = (title: string, by: string, url: string): HTMLElement => el("li", {}, el("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, title), el("span", {}, by));
export const creditsPage = (): HTMLElement => el("div", { class: "credit-list" }, el("p", {}, "Cars, suits, helmets, the league's circuits, engines, music and the advert are this game's own work. These parts come from others."), el("ul", {}, ...PARTS.map(([t, b, u]) => link(t, b, u))), el("h3", {}, "Real circuits"), el("p", { class: "dim" }, "Worked out from open maps and surveys, then smoothed so that a car can race on them. Nobody named here, and no circuit, has anything to do with this game."), el("ul", {}, ...MAPS.map(([t, b, u]) => link(t, b, u))), el("h3", {}, "Photos on the phone"), el("p", { class: "dim" }, "Used under ", el("a", { href: "https://creativecommons.org/licenses/by/2.0/", target: "_blank", rel: "noopener noreferrer" }, "CC BY 2.0"), ", cropped and made smaller. The photographers have nothing to do with this game."), el("ul", {}, ...PHOTOS.map(([, t, b, u]) => link(t, b, u))));
