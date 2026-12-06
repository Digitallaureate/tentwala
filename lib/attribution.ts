// How a visit began, saved with a quote request to show where leads come from.
export type LeadAttribution = {
  utm_source: string;
  utm_medium: string;
  utm_campaign: string;
  referrer: string;
  landing_page: string;
};

const STORAGE_KEY = "tentwala_attribution";

function readCurrentVisit(): LeadAttribution {
  const search = new URLSearchParams(window.location.search);
  const param = (name: string) => search.get(name)?.slice(0, 100) ?? "";
  let referrer = "";

  try {
    const url = new URL(document.referrer);
    referrer = url.host === window.location.host ? "" : url.host;
  } catch {
    // Direct visit: there is no referrer.
  }

  return {
    utm_source: param("utm_source"),
    utm_medium: param("utm_medium"),
    utm_campaign: param("utm_campaign"),
    referrer,
    landing_page: window.location.pathname,
  };
}

// Keeps the first page of the browser-tab session.
export function captureAttribution() {
  try {
    if (!window.sessionStorage.getItem(STORAGE_KEY)) {
      window.sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(readCurrentVisit())
      );
    }
  } catch {
    // Storage can be blocked; this must not break the page.
  }
}

export function getAttribution(): LeadAttribution | null {
  try {
    const stored = window.sessionStorage.getItem(STORAGE_KEY);
    return stored ? (JSON.parse(stored) as LeadAttribution) : null;
  } catch {
    return null;
  }
}
