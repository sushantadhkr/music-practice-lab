import React from "react";

export function Button({
  children,
  variant = "soft",
  size = "md",
  className = "",
  type = "button",
  full = false,
  grow = false,
  iconOnly = false,
  ...rest
}) {
  const classes = [
    "mpl-btn",
    variant,
    size !== "md" ? size : "",
    full ? "full" : "",
    grow ? "grow" : "",
    iconOnly ? "icon-only" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <button type={type} className={classes} {...rest}>
      {children}
    </button>
  );
}

export function IconButton({
  children,
  variant = "soft",
  size = "md",
  className = "",
  type = "button",
  label,
  ...rest
}) {
  const classes = [
    "mpl-iconbtn",
    variant !== "soft" ? variant : "",
    size !== "md" ? size : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <button type={type} className={classes} aria-label={label} title={label} {...rest}>
      {children}
    </button>
  );
}
