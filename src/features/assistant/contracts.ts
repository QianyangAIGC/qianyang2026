export type AdvisorMode = { key: string; name: string; englishName: string; welcome: string; questions: string[] };
export type AdvisorAvailability = { modes: AdvisorMode[]; canTest: boolean };
export type AdvisorCase = { title: string; href: string };
