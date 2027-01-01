function parseOrigin(value, variableName) {
  let parsed;

  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${variableName} must be a valid absolute URL.`);
  }

  if (
    !["http:", "https:"].includes(parsed.protocol) ||
    parsed.username ||
    parsed.password ||
    parsed.pathname !== "/" ||
    parsed.search ||
    parsed.hash
  ) {
    throw new Error(
      `${variableName} must be an HTTP(S) origin without credentials, path, query or hash.`,
    );
  }

  return parsed;
}

export function validateServerConfig(
  env = process.env,
  mailerConfigured = false,
) {
  const appOrigin = parseOrigin(
    env.APP_ORIGIN || "http://localhost:4200",
    "APP_ORIGIN",
  );

  const publicUrl = parseOrigin(
    env.APP_PUBLIC_URL || "http://localhost:4200",
    "APP_PUBLIC_URL",
  );

  // Production URLs must use HTTPS.
  if (env.NODE_ENV === "production") {
    if (appOrigin.protocol !== "https:" || publicUrl.protocol !== "https:") {
      throw new Error(
        "Production APP_ORIGIN and APP_PUBLIC_URL must use HTTPS.",
      );
    }
  }

  // Both URLs must point to the same application in every environment.
  if (publicUrl.origin !== appOrigin.origin) {
    throw new Error(
      "APP_PUBLIC_URL must match APP_ORIGIN so reset links point to the configured application.",
    );
  }

  if (env.NODE_ENV === "production") {
    if (!mailerConfigured) {
      throw new Error(
        "Production requires configured SMTP so password recovery can send real email.",
      );
    }

    const cookieName = env.COOKIE_NAME?.trim() || "__Host-driveeasy_session";

    if (!cookieName.startsWith("__Host-")) {
      throw new Error("Production COOKIE_NAME must use the __Host- prefix.");
    }
  }

  return {
    appOrigin: appOrigin.origin,
    publicUrl: publicUrl.origin,
  };
}
