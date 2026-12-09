/** A brand overlay: name, title, logo, and optional palette overrides (CSS variables from palette.css) per mode.
 *  Only files in this folder may contain color literals. */
export type Brand = {
  name: string;
  title?: string;
  /** Shown small beside the title, e.g. the customer's name. */
  org?: string;
  logoUrl?: string; // e.g. /brands/<name>/logo.svg in client/public
  /** Show the concentric-circles mark (in --brand) when there is no logo file. */
  mark?: boolean;
  light?: Record<`--${string}`, string>;
  dark?: Record<`--${string}`, string>;
};
