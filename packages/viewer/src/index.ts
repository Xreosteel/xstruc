// @xstruc/viewer: the 3D view of an engine model (architecture v2 §3, backlog #40).
export { createViewer, type Viewer, type ViewerOptions, type ViewKind } from "./viewer.ts";
export { sceneData, stepLayers, concreteOf, toScene, type SceneData, type LayerData, type Segment, type Prism, type V3 } from "./scene-data.ts";
export { createSite, type Site, type SiteItem, type SiteOptions } from "./site.ts";
export { footprint, onSite, siteBox, snap, freeSpot, centredAt, type Place, type Box2 } from "./site-data.ts";
