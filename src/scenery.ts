// A chapter keeps its setting even if a route visits its orders out of sequence.
export const settings = ['город', 'оранжерея', 'обсерватория', 'гавань', 'горный перевал', 'депо'] as const;
const locations = [
  'street labels-and-seals stencil-carousel register-table little-workshop second-edition print-window city-prints binding-tables letterpress-post shopfront-signs museum-labels roof-engravings paper-theatre clock-workbench street-market bakery-at-dawn paper-masks bicycle-yard kiosk-windows chalk-gym shoemakers-bench lamplighter courtyard-games confectionery-moulds tile-panels market-labels bridge-shadows master-workbench',
  'glasshouse type-and-binding shelf-print edition-proofs proof-choices restorer-choices ceramic-workshop stained-glass winter-greenhouse birds-in-print tea-table weavers-patterns folded-paper herbarium-sheets magnified-marks paper-pavilions seed-packets glass-vessels honeycomb-prints wood-inlay paper-fans garden-tools wet-garden cloth-light',
  'night central-archive ghost-ink last-proof typecase-branches scales-and-locks marked-proof after-last-tram observatory-windows library-reserves exhibition-prints photographers-negatives orchestra-parts old-antennas light-laboratory chess-impressions printing-codes observatory-prints printed-cinema wax-cylinders clock-dials quiet-windowpanes atlas-stamps hour-marks final-imprint',
  'mist-maps checkpoint-sheet fog-harbour weather-office cartographers-desk harbour-tides river-crossing rain-umbrellas wind-kites rope-craft sluice-drawings regatta-flags shell-impressions river-lanterns canal-gates map-seams',
  'animal-tracks mill-diagrams alpine-beacons lift-diagrams snow-prints dig-catalogue mineral-catalogue weather-station-cards carving-blocks cave-maps north-windows far-edges',
  'depot-mosaic workshop-markings batch-inspection labels-in-motion restoration-circuit trial-press edition-layout type-inventory interchange-prints four-part-boxes night-tram bell-casting toy-repair luggage-tags domino-score-sheets seals-and-wax tickets-and-stamps signal-proof before-print',
];
export const chapterScenes = new Map(locations.flatMap((list,i)=>list.split(' ').map(id=>[id,i] as const)));
export const restorationScenes = [0,1,3,2,3,4];
