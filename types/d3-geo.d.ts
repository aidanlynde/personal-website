// the few parts of d3-geo the travel globe uses
declare module 'd3-geo' {
  type Point = [number, number];
  export interface Projection {
    (p: Point): Point | null;
    invert(p: Point): Point | null;
    rotate(r: [number, number]): this;
    translate(p: Point): this;
    scale(k: number): this;
    clipAngle(a: number): this;
    precision(p: number): this;
  }
  export function geoOrthographic(): Projection;
  export function geoPath(projection: Projection, context: CanvasRenderingContext2D): (shape: unknown) => void;
  export function geoGraticule10(): unknown;
  export function geoDistance(a: Point, b: Point): number;
}
