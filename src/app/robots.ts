import type { MetadataRoute } from "next";
import { siteOrigin } from "@/lib/journal-content";
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/api/journal/media/"],
      disallow: ["/admin/", "/editor/", "/api/", "/booking/status/"],
    },
    sitemap: `${siteOrigin()}/sitemap.xml`,
  };
}
