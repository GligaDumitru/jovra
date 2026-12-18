import "server-only";

import { cache } from "react";

import { getSharedResume } from "@/lib/resume/service";

// The one loader for the share page, its metadata and its social image
// (spec 0009, AC-7): the live gate, then the cached full read. React's
// cache() runs it once per request, so the page and generateMetadata share
// one gate query.
export const loadSharedResume = cache((shareId: string) => getSharedResume(shareId));
