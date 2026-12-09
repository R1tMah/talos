import { bulletLayout, type BulletLayout } from "./bulletLayout";
import type { LineFitCalibration } from "./readCalibration";

/** The template bullets are estimated against, and its layout. */
export interface FitTarget<T extends FitTemplate = FitTemplate> {
  template: T;
  layout: BulletLayout;
}

export interface FitTemplate {
  id: string;
  name: string;
  preambleTex: string;
  lineFit: LineFitCalibration | null;
}

/**
 * The template with id `id`, else the first one with a preamble. None when no template has a
 * preamble: an estimate against LaTeX's defaults would say nothing about the real resume.
 */
export function fitTarget<T extends FitTemplate>(templates: T[], id: string | null = null): FitTarget<T> | null {
  const template = templates.find((t) => t.id === id && t.preambleTex.trim()) ?? templates.find((t) => t.preambleTex.trim());
  return template ? { template, layout: bulletLayout(template.preambleTex, template.lineFit) } : null;
}
