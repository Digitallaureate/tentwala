import { getAnalyticsClient, track } from "@/lib/analytics";
import { captureAttribution } from "@/lib/attribution";

captureAttribution();
// Starting Analytics here records visits, page views and engagement time.
void getAnalyticsClient();

// One listener covers every phone, email and WhatsApp link on the site.
document.addEventListener(
  "click",
  (event) => {
    const link =
      event.target instanceof Element ? event.target.closest("a[href]") : null;
    const href = link?.getAttribute("href") ?? "";

    if (href.startsWith("tel:")) {
      track("call_click");
    } else if (href.startsWith("mailto:")) {
      track("email_click");
    } else if (href.startsWith("https://wa.me/")) {
      track("whatsapp_open", { source: "link" });
    }
  },
  true
);
