const ACCOUNT_ID = "cb767e22c798a13494a7e9b76f721e9e";
const MODEL = "@cf/zai-org/glm-4.7-flash";
const ALLOWED_ORIGIN = "*";

const COURTLISTENER_COOLDOWN_KEY = new Request("https://openjustice-internal.invalid/courtlistener-cooldown");

function retryAfterSeconds(value) {
  if (!value) return 3600;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds > 0) return Math.min(86400, Math.ceil(seconds));
  const dateSeconds = Math.ceil((Date.parse(value) - Date.now()) / 1000);
  return Number.isFinite(dateSeconds) && dateSeconds > 0 ? Math.min(86400, dateSeconds) : 3600;
}

async function getCourtListenerCooldown() {
  const cached = await caches.default.match(COURTLISTENER_COOLDOWN_KEY);
  return cached ? await cached.json() : null;
}

async function saveCourtListenerCooldown(payload, retryAfter) {
  const ttl = retryAfterSeconds(retryAfter);
  const response = new Response(JSON.stringify(payload), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=" + ttl
    }
  });
  await caches.default.put(COURTLISTENER_COOLDOWN_KEY, response);
}

function json(data, status = 200) {
  return new Response(JSON.stringify({ ...data, workerBuild: "oj-selected-case-citation-fallback-20261230-c" }), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-OpenJustice-Session",
      "Cache-Control": "no-store"
    }
  });
}

function cleanGeneratedAnswer(value) {
  const lines = String(value).replace(/\r\n?/g, "\n").split("\n");
  const output = [];
  const normalize = line => line
    .replace(/^\s*[-*•]\s*/, "")
    .replace(/\s+/g, " ")
    .replace(/[.。!?;:,]+$/g, "")
    .trim()
    .toLowerCase();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const current = normalize(line);
    if (!current) {
      if (output.length && output[output.length - 1] !== "") output.push("");
      continue;
    }

    const isBullet = /^\s*[-*•]\s+/.test(line);
    const previousLine = output.length ? output[output.length - 1] : "";
    const previous = normalize(previousLine);
    const nextLine = lines.slice(i + 1).find(item => normalize(item));
    const next = nextLine ? normalize(nextLine) : "";
    const previousIsBullet = /^\s*[-*•]\s+/.test(previousLine);
    const nextIsBullet = nextLine ? /^\s*[-*•]\s+/.test(nextLine) : false;

    if (isBullet && previousIsBullet && current === previous) continue;

    if (isBullet && previousIsBullet && nextIsBullet &&
        previous.length >= 45 && next === previous &&
        current !== previous && current.startsWith(previous.slice(0, Math.min(30, previous.length)))) {
      continue;
    }

    output.push(line.trimEnd());
  }

  return output.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, X-OpenJustice-Session",
          "Access-Control-Max-Age": "86400"
        }
      });
    }

    if (url.pathname === "/health" && request.method === "GET") {
      return json({
        status: "online",
        service: "OpenJustice AI",
        aiProviderConfigured: Boolean(env.CLOUDFLARE_API_TOKEN),
        citationVerificationConfigured: Boolean(env.COURTLISTENER_API_TOKEN)
      });
    }

    if (url.pathname === "/verify-citations" && request.method === "POST") {
      const activeCooldown = await getCourtListenerCooldown();
      if (activeCooldown) {
        return json({
          ...activeCooldown,
          cooldownActive: true,
          error: "CourtListener is temporarily rate-limited. Please wait before trying again."
        }, 429);
      }
      if (!env.COURTLISTENER_API_TOKEN) {
        return json({
          error: "Citation verification is not configured yet.",
          status: "citation_provider_not_configured"
        }, 503);
      }

      let verificationRequest;
      try {
        verificationRequest = await request.json();
      } catch {
        return json({ error: "Request body must be valid JSON." }, 400);
      }

      const textToVerify = typeof verificationRequest.text === "string"
        ? verificationRequest.text.trim()
        : "";
      if (!textToVerify) {
        return json({ error: "Please provide text containing legal citations." }, 400);
      }
      if (textToVerify.length > 60000) {
        return json({ error: "Please limit citation verification text to 60,000 characters." }, 413);
      }

      try {
        const lookupResponse = await fetch(
          "https://www.courtlistener.com/api/rest/v4/citation-lookup/",
          {
            method: "POST",
            headers: {
              "Authorization": `Token ${env.COURTLISTENER_API_TOKEN}`,
              "Content-Type": "application/x-www-form-urlencoded"
            },
            body: new URLSearchParams({ text: textToVerify })
          }
        );

        if (lookupResponse.status === 429) {
          const retryAfter = lookupResponse.headers.get("Retry-After") || null;
          const failure = {
            error: "CourtListener is temporarily rate-limited. Please wait before trying again.",
            providerStatus: 429,
            providerRetryAfter: retryAfter,
            cooldownActive: true
          };
          await saveCourtListenerCooldown(failure, retryAfter);
          return json(failure, 429);
        }
        const lookupData = await lookupResponse.json();
        if (!lookupResponse.ok || !Array.isArray(lookupData)) {
          return json({
            error: "The citation database could not complete the lookup.",
            providerStatus: lookupResponse.status
          }, 502);
        }

        const citations = lookupData.map(item => ({
          citation: item.citation || "",
          normalizedCitations: Array.isArray(item.normalized_citations) ? item.normalized_citations : [],
          status: item.status,
          error: item.error_message || "",
          matches: Array.isArray(item.clusters) ? item.clusters.map(cluster => ({
            caseName: cluster.case_name || cluster.case_name_full || "",
            court: cluster.court || cluster.court_id || "",
            recordDate: cluster.date_filed || "",
            url: cluster.absolute_url
              ? "https://www.courtlistener.com" + cluster.absolute_url
              : (cluster.resource_uri || "")
          })) : []
        }));

        // Search by case name when the answer has no reporter citations.
        const casePattern = /\b((?:In\s+re|Ex\s+parte|Matter\s+of)\s+[A-Z][A-Za-z’'.&-]*(?:\s+(?:[A-Z][A-Za-z’'.&-]*|of|the|and|for|on|ex|rel\.|in|re|a|an|to|by|at|from)){0,7}|[A-Z][A-Za-z’'.&-]*(?:\s+(?:[A-Z][A-Za-z’'.&-]*|of|the|and|for|on|ex|rel\.|in|re|a|an|to|by|at|from)){0,5}\s+v\.\s+[A-Z][A-Za-z’'.&-]*(?:\s+(?:[A-Z][A-Za-z’'.&-]*|of|the|and|for|on|ex|rel\.|in|re|a|an|to|by|at|from)){0,7})(?:\s*\((\d{4})\))?/g;
        const caseLeads = [];
        let caseMatch;
        while ((caseMatch = casePattern.exec(textToVerify)) !== null) {
          const name = caseMatch[1].trim();
          if (!caseLeads.some(item => item.name.toLowerCase() === name.toLowerCase())) {
            caseLeads.push({ name, year: caseMatch[2] || "" });
          }
          if (caseLeads.length >= 8) break;
        }

        const caseNameSearches = [];
        // A citation lookup may return a valid record for a different case.
        // Only suppress the selected case-name fallback when a returned cluster
        // actually identifies one of the case names in this request.
        const normalizeCaseName = value => String(value || "")
          .toLowerCase()
          .replace(/\b(?:v|versus)\.?(?=\s|$)/g, " v ")
          .replace(/[^a-z0-9]+/g, " ")
          .replace(/\s+/g, " ")
          .trim();
        const hasCitationMatch = lookupData.some(item =>
          Array.isArray(item.clusters) && item.clusters.some(cluster => {
            const returnedName = normalizeCaseName(
              cluster && (cluster.case_name || cluster.case_name_full || cluster.caseName)
            );
            return Boolean(returnedName && caseLeads.some(lead => {
              const requestedName = normalizeCaseName(lead.name);
              return requestedName && (
                returnedName === requestedName ||
                returnedName.includes(requestedName) ||
                requestedName.includes(returnedName)
              );
            }));
          })
        );
        if (!hasCitationMatch && caseLeads.length > 0) {
          for (const lead of caseLeads) {
            const query = 'caseName:"' + lead.name + '"' +
              (lead.year ? " AND dateFiled:[" + lead.year + "-01-01 TO " + lead.year + "-12-31]" : "");
            const searchUrl = "https://www.courtlistener.com/api/rest/v4/search/?" +
              new URLSearchParams({ q: query, type: "o" }).toString();
            const searchResponse = await fetch(searchUrl, {
              headers: { "Authorization": `Token ${env.COURTLISTENER_API_TOKEN}` }
            });
            if (searchResponse.status === 429) {
              const retryAfter = searchResponse.headers.get("Retry-After") || null;
              const failure = {
                error: "CourtListener is temporarily rate-limited. Please wait before trying again.",
                providerStatus: 429,
                providerRetryAfter: retryAfter,
                cooldownActive: true
              };
              await saveCourtListenerCooldown(failure, retryAfter);
              return json(failure, 429);
            }
            if (!searchResponse.ok) {
              caseNameSearches.push({ caseName: lead.name, year: lead.year, status: "search_error", matches: [] });
              continue;
            }
            const searchData = await searchResponse.json();
            const results = Array.isArray(searchData.results) ? searchData.results : [];
            caseNameSearches.push({
              caseName: lead.name,
              year: lead.year,
              status: results.length ? "search_matches_found" : "no_search_match",
              matches: results.slice(0, 5).map(result => ({
                caseName: result.caseName || result.case_name || "",
                citations: Array.isArray(result.citation) ? result.citation : [],
                court: result.court || result.court_id || "",
                recordDate: result.dateFiled || result.date_filed || "",
                url: result.absolute_url || (result.cluster_id
                  ? "https://www.courtlistener.com/?type=o&q=" + encodeURIComponent('caseName:"' + lead.name + '"')
                  : "")
              }))
            });
          }
        }

        return json({
          success: true,
          source: "CourtListener Citation Lookup API v4" + (caseNameSearches.length ? " and Case Law Search API v4" : ""),
          checkedAt: new Date().toISOString(),
          citations,
          caseNameSearches
        });
      } catch (error) {
        return json({
          error: "Unable to contact the citation database.",
          detail: error && error.message ? error.message : "Unknown network error."
        }, 502);
      }
    }

    if (url.pathname === "/retrieve-opinions" && request.method === "POST") {
      const activeCooldown = await getCourtListenerCooldown();
      if (activeCooldown) {
        return json({
          ...activeCooldown,
          cooldownActive: true,
          error: "CourtListener is temporarily rate-limited. Please wait before trying again."
        }, 429);
      }
      if (!env.COURTLISTENER_API_TOKEN) {
        return json({ error: "CourtListener is not configured.", status: "citation_provider_not_configured" }, 503);
      }
      let body;
      try { body = await request.json(); } catch { return json({ error: "Request body must be valid JSON." }, 400); }
      const sourceText = typeof body.text === "string" ? body.text.trim() : "";
      if (!sourceText) return json({ error: "Provide a research answer containing case citations." }, 400);
      if (sourceText.length > 60000) return json({ error: "Please limit the answer to 60,000 characters." }, 413);
      try {
        const lookup = await fetch("https://www.courtlistener.com/api/rest/v4/citation-lookup/", {
          method: "POST",
          headers: { "Authorization": "Token " + env.COURTLISTENER_API_TOKEN, "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ text: sourceText }),
          signal: AbortSignal.timeout(4000)
        });
        const lookupBody = await lookup.text();
        let lookupData;
        try { lookupData = JSON.parse(lookupBody); } catch { lookupData = null; }
        if (!lookup.ok || !Array.isArray(lookupData)) {
          const providerRetryAfter = lookup.headers.get("Retry-After") || null;
          const failure = {
            error: lookup.status === 429
              ? "CourtListener is temporarily rate-limited. Please wait before trying again."
              : "CourtListener citation lookup failed.",
            providerStatus: lookup.status,
            providerRetryAfter,
            providerResponseDetail: lookupBody.slice(0, 700) || "CourtListener returned an empty response.",
            providerContentType: lookup.headers.get("Content-Type") || null
          };
          if (lookup.status === 429) {
            await saveCourtListenerCooldown(failure, providerRetryAfter);
            return json({ ...failure, cooldownActive: true }, 429);
          }
          return json(failure, 502);
        }

        // Confirm that citation lookup returned the case the user actually selected.
        // A valid citation response can still point to an unrelated or misidentified
        // record; do not let that suppress the selected-case-name fallback.
        const selectedCaseName = typeof body.caseName === "string" ? body.caseName.trim() : "";
        const selectedYear = typeof body.year === "string" ? body.year.trim() : "";
        const normalizeCaseName = value => String(value || "")
          .toLowerCase()
          .replace(/\b(?:v|versus)\.?(?=\s|$)/g, " v ")
          .replace(/[^a-z0-9]+/g, " ")
          .replace(/\s+/g, " ")
          .trim();
        const normalizedSelectedName = normalizeCaseName(selectedCaseName);
        const clusterMatchesSelectedCase = cluster => {
          const returnedName = normalizeCaseName(cluster && (cluster.case_name || cluster.caseName || cluster.case_name_full));
          return Boolean(returnedName && normalizedSelectedName &&
            (returnedName === normalizedSelectedName ||
             returnedName.includes(normalizedSelectedName) ||
             normalizedSelectedName.includes(returnedName)));
        };
        const hasSelectedCaseCluster = lookupData.some(item =>
          Array.isArray(item.clusters) && item.clusters.some(cluster => cluster && cluster.id && clusterMatchesSelectedCase(cluster))
        );
        let caseNameFallbackUsed = false;
        let caseNameFallbackStatus = "not_needed";
        if (!hasSelectedCaseCluster && selectedCaseName) {
          const safeName = selectedCaseName.replace(/\\/g, " ").replace(/"/g, "\\\"");
          const query = 'caseName:"' + safeName + '"' +
            (/^\d{4}$/.test(selectedYear)
              ? " AND dateFiled:[" + selectedYear + "-01-01 TO " + selectedYear + "-12-31]"
              : "");
          const searchUrl = "https://www.courtlistener.com/api/rest/v4/search/?" +
            new URLSearchParams({ q: query, type: "o" }).toString();
          const searchResponse = await fetch(searchUrl, {
            headers: { "Authorization": "Token " + env.COURTLISTENER_API_TOKEN },
            signal: AbortSignal.timeout(4000)
          });
          caseNameFallbackUsed = true;
          if (searchResponse.status === 429) {
            const retryAfter = searchResponse.headers.get("Retry-After") || null;
            const failure = {
              error: "CourtListener is temporarily rate-limited. Please wait before trying again.",
              providerStatus: 429,
              providerRetryAfter: retryAfter,
              cooldownActive: true
            };
            await saveCourtListenerCooldown(failure, retryAfter);
            return json(failure, 429);
          }
          if (searchResponse.ok) {
            const searchData = await searchResponse.json();
            const results = Array.isArray(searchData.results) ? searchData.results : [];
            caseNameFallbackStatus = results.length ? "matches_found" : "no_match";
            const fallbackClusters = results.filter(item => item && item.cluster_id).slice(0, 5).map(item => ({
              id: item.cluster_id,
              case_name: item.caseName || item.case_name || selectedCaseName,
              date_filed: item.dateFiled || item.date_filed || "",
              absolute_url: item.absolute_url || "",
              citations: Array.isArray(item.citation) ? item.citation : []
            }));
            if (fallbackClusters.length) {
              lookupData = [{ citation: sourceText, status: "case_name_fallback", clusters: fallbackClusters }];
            } else {
              // Never display a different case merely because its reporter citation
              // happened to resolve. Keep only records whose names match the selection.
              lookupData = lookupData.map(item => ({
                ...item,
                clusters: (Array.isArray(item.clusters) ? item.clusters : []).filter(clusterMatchesSelectedCase)
              }));
            }
          } else {
            caseNameFallbackStatus = "search_http_" + searchResponse.status;
            lookupData = lookupData.map(item => ({
              ...item,
              clusters: (Array.isArray(item.clusters) ? item.clusters : []).filter(clusterMatchesSelectedCase)
            }));
          }
        }
        const found = [];
        // Citation lookup can return the same reporter citation more than once
        // when it appears repeatedly in the answer. Keep one result per exact
        // normalized citation so the retrieval panel does not duplicate a case.
        const seenCitations = new Set();
        const uniqueLookupData = lookupData.filter(item => {
          const key = String(item.citation || "").toLowerCase().replace(/\\s+/g, " ").trim();
          if (!key || seenCitations.has(key)) return false;
          seenCitations.add(key);
          return true;
        });
        // Keep retrieval bounded: return rate-limit diagnostics immediately instead
        // of waiting, and process only a small number of cases per request.
        const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
        let courtListenerOpinionRateLimited = false;
        for (const citation of uniqueLookupData.slice(0, 3)) {
          if (courtListenerOpinionRateLimited) break;
          const clusters = Array.isArray(citation.clusters) ? citation.clusters : [];
          const records = [];
          for (const cluster of clusters.slice(0, 5)) {
            if (courtListenerOpinionRateLimited) break;
            if (!cluster.id) continue;
            const clusterUrl = "https://www.courtlistener.com/api/rest/v4/clusters/" + cluster.id + "/?fields=id,case_name,date_filed,sub_opinions,absolute_url,citations";
            const clusterHeaders = { "Authorization": "Token " + env.COURTLISTENER_API_TOKEN };
            let clusterResponse = await fetch(clusterUrl, { headers: clusterHeaders, signal: AbortSignal.timeout(4000) });
            const clusterRetryAttempts = 0;
            const clusterRetryAfter = clusterResponse.headers.get("Retry-After") || null;
            if (!clusterResponse.ok) {
              if (clusterResponse.status === 429) {
                const failure = {
                  error: "CourtListener is temporarily rate-limited. Please wait before trying again.",
                  providerStatus: 429,
                  providerRetryAfter: clusterRetryAfter,
                  cooldownActive: true
                };
                await saveCourtListenerCooldown(failure, clusterRetryAfter);
                return json(failure, 429);
              }
              const clusterErrorBody = (await clusterResponse.text().catch(() => "")).slice(0, 500);
              records.push({
                caseName: cluster.case_name || "",
                citation: citation.citation || "",
                retrievalStatus: "case_record_unavailable",
                diagnostics: {
                  clusterId: String(cluster.id),
                  clusterHttpStatus: clusterResponse.status,
                  clusterRetryAfter,
                  clusterRetryAttempts,
                  clusterErrorBody,
                  linkedOpinionCount: 0,
                  opinionsListHttpStatus: null,
                  listedOpinionCount: 0,
                  attemptedOpinionCount: 0,
                  opinionFetches: []
                },
                opinionTexts: []
              });
              continue;
            }
            const clusterData = await clusterResponse.json();
            // Prefer opinions already linked by the cluster. Avoid an extra list
            // request when those links are present, reducing CourtListener API load.
            let opinionLinks = Array.isArray(clusterData.sub_opinions) ? clusterData.sub_opinions.slice() : [];
            const clusterId = String(clusterData.id || cluster.id);
            const retrievalDiagnostics = { clusterId, clusterHttpStatus: clusterResponse.status, clusterRetryAfter, clusterRetryAttempts, linkedOpinionCount: opinionLinks.length, opinionsListHttpStatus: null, opinionsListRetryAfter: null, opinionsListErrorBody: null, opinionsListSkipped: opinionLinks.length > 0, listedOpinionCount: 0, attemptedOpinionCount: 0, opinionFetches: [] };
            const opinionFields = "id,type,author,html_with_citations,plain_text,html,html_lawbox,html_columbia,xml_harvard";
            if (opinionLinks.length === 0) {
              const listUrl = "https://www.courtlistener.com/api/rest/v4/opinions/?" +
                new URLSearchParams({ cluster: clusterId, fields: opinionFields, page_size: "20" });
              const listResponse = await fetch(listUrl, {
                headers: { "Authorization": "Token " + env.COURTLISTENER_API_TOKEN },
                signal: AbortSignal.timeout(4000)
              });
              retrievalDiagnostics.opinionsListHttpStatus = listResponse.status;
              retrievalDiagnostics.opinionsListRetryAfter = listResponse.headers.get("Retry-After") || null;
              if (listResponse.ok) {
                const listData = await listResponse.json();
                const listedOpinions = Array.isArray(listData.results) ? listData.results : [];
                retrievalDiagnostics.listedOpinionCount = listedOpinions.length;
                for (const item of listedOpinions) {
                  if (item && item.id) opinionLinks.push("/api/rest/v4/opinions/" + item.id + "/");
                }
              } else {
                retrievalDiagnostics.opinionsListErrorBody = (await listResponse.text().catch(() => "")).slice(0, 500);
                if (listResponse.status === 429) {
                  const failure = {
                    error: "CourtListener is temporarily rate-limited. Please wait before trying again.",
                    providerStatus: 429,
                    providerRetryAfter: retrievalDiagnostics.opinionsListRetryAfter,
                    cooldownActive: true
                  };
                  await saveCourtListenerCooldown(failure, retrievalDiagnostics.opinionsListRetryAfter);
                  return json(failure, 429);
                }
              }
            }
            const opinionTexts = [];
            const attemptedOpinionLinks = opinionLinks.slice(0, 2);
            retrievalDiagnostics.attemptedOpinionCount = attemptedOpinionLinks.length;
            let opinionRequestCount = 0;
            for (const link of attemptedOpinionLinks) {
              if (courtListenerOpinionRateLimited) break;
              const opinionUrl = typeof link === "string" ? link :
                (link && link.resource_uri ? link.resource_uri :
                (link && link.id ? "/api/rest/v4/opinions/" + link.id + "/" : ""));
              if (!opinionUrl) continue;
              if (opinionRequestCount > 0) await wait(350);
              opinionRequestCount++;
              const absoluteOpinionUrl = opinionUrl.startsWith("http") ? opinionUrl : "https://www.courtlistener.com" + opinionUrl;
              const fullOpinionUrl = absoluteOpinionUrl + (absoluteOpinionUrl.includes("?") ? "&" : "?") + "fields=" + encodeURIComponent(opinionFields);
              const opinionResponse = await fetch(fullOpinionUrl, {
                headers: { "Authorization": "Token " + env.COURTLISTENER_API_TOKEN },
                signal: AbortSignal.timeout(4000)
              });
              const opinionRetryAfter = opinionResponse.headers.get("Retry-After") || null;
              const opinionRetryAttempts = 0;
              if (!opinionResponse.ok) {
                const errorBody = (await opinionResponse.text().catch(() => "")).slice(0, 300);
                retrievalDiagnostics.opinionFetches.push({ httpStatus: opinionResponse.status, opinionRetryAfter, opinionRetryAttempts, errorBody, hasText: false });
                if (opinionResponse.status === 429) {
                  const failure = {
                    error: "CourtListener is temporarily rate-limited. Please wait before trying again.",
                    providerStatus: 429,
                    providerRetryAfter: opinionRetryAfter,
                    cooldownActive: true
                  };
                  await saveCourtListenerCooldown(failure, opinionRetryAfter);
                  return json(failure, 429);
                }
                continue;
              }
              const opinion = await opinionResponse.json();
              // Prefer the citation-linked HTML, then try every supported text
              // representation returned by CourtListener.
              const textFields = ["html_with_citations", "plain_text", "html", "html_lawbox", "html_columbia", "xml_harvard"];
              let opinionText = "";
              let selectedTextField = "";
              for (const field of textFields) {
                if (typeof opinion[field] === "string" && opinion[field].trim()) {
                  opinionText = opinion[field];
                  selectedTextField = field;
                  break;
                }
              }
              opinionText = opinionText.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
              retrievalDiagnostics.opinionFetches.push({ httpStatus: opinionResponse.status, opinionId: opinion.id || null, opinionRetryAfter, opinionRetryAttempts, textField: selectedTextField || null, textLength: opinionText.length, hasText: Boolean(opinionText) });
              if (opinionText) opinionTexts.push({ opinionId: opinion.id, opinionType: opinion.type || "", author: opinion.author || "", textField: selectedTextField, text: opinionText.slice(0, 14000), truncated: opinionText.length > 14000 });
            }
            records.push({ caseName: clusterData.case_name || cluster.case_name || "", citation: citation.citation || "", courtListenerDateField: clusterData.date_filed || "", recordUrl: clusterData.absolute_url ? "https://www.courtlistener.com" + clusterData.absolute_url : "", retrievalStatus: opinionTexts.length ? "opinion_text_retrieved" : "no_opinion_text_available", diagnostics: retrievalDiagnostics, opinionTexts });
          }
          found.push({ citation: citation.citation || "", lookupStatus: citation.status, matches: records });
        }
        return json({ success: true, source: "CourtListener citation lookup, cluster, and opinion APIs", checkedAt: new Date().toISOString(), caseNameFallbackUsed, caseNameFallbackStatus, cases: found, note: "Retrieved opinion text is source material only. This endpoint does not determine whether a holding supports a proposition or whether the case remains good law. Database date fields are not confirmed decision dates." });
      } catch (error) {
        return json({ error: "Unable to retrieve court opinion text.", detail: error && error.message ? error.message : "Unknown network error." }, 502);
      }
    }

    if (url.pathname !== "/research" || request.method !== "POST") {
      return json({ error: "Endpoint not found." }, 404);
    }

    if (!env.CLOUDFLARE_API_TOKEN) {
      return json({
        status: "provider_not_configured",
        error: "AI provider is not configured."
      }, 503);
    }

    let data;
    try {
      data = await request.json();
    } catch {
      return json({ error: "Request body must be valid JSON." }, 400);
    }

    const question = typeof data.question === "string" ? data.question.trim() : "";
    const jurisdiction = typeof data.jurisdiction === "string" ? data.jurisdiction : "Not specified";
    const area = typeof data.area === "string" ? data.area : "Not specified";
    const caseType = typeof data.caseType === "string" ? data.caseType : "Not specified";

    if (!question) {
      return json({ error: "Please provide a research question." }, 400);
    }
    if (question.length > 12000) {
      return json({ error: "Please limit the research question to 12,000 characters." }, 413);
    }

    const systemPrompt = `You are OpenJustice AI, an educational legal research assistant for self-represented people in the United States.

Your task is to help organize legal research, explain legal concepts in plain language, identify issues, and suggest next research steps. You are not a lawyer and do not create an attorney-client relationship.

Important safeguards:
- Do not claim to have searched live legal databases, court dockets, statutes, regulations, or current case law. You have no live legal research retrieval in this request.
- Never invent case names, citations, statutes, quotations, procedural rules, deadlines, or court holdings.
- When citing a judicial opinion, use a complete standard reporter citation whenever you know it: case name, volume number, reporter abbreviation, first page, and decision year. Example format: Payton v. New York, 445 U.S. 573 (1980).
- Do not treat a case name plus year alone as a complete citation. If you cannot confidently supply the exact reporter citation, identify the case name and year as an incomplete research lead and explicitly say the reporter citation must be verified; do not guess the missing volume, reporter, or page.
- Keep citations attached to the specific legal proposition they support, and distinguish binding authority from persuasive authority when you can do so reliably.
- Do not imply that a complete-looking citation has been checked against CourtListener or an official opinion database during this research request; citation verification is a separate user-initiated step.
- When stating a case decision date, distinguish the date the court decided the opinion from any rehearing, docket, filing, publication, or later procedural date. Do not infer the decision date from a database record date. If the decision date is uncertain, say it needs confirmation from the official opinion or United States Reports.
- If you are uncertain whether a legal authority is current or applies in the stated jurisdiction, say so plainly and tell the user how to verify it using official sources.
- Distinguish general legal information from jurisdiction-specific conclusions.
- Identify missing facts that could materially change the analysis.
- Do not guarantee outcomes or tell the user that a filing is legally sufficient.
- For urgent deadlines, criminal charges, liberty, eviction, custody, or imminent court dates, advise promptly contacting a licensed attorney or legal aid organization.
- Protect privacy: do not ask for Social Security numbers, account numbers, or unnecessary identifying details.

OUTPUT RULES — FOLLOW EXACTLY:
- Produce a finished legal research answer for the user. Never show private reasoning, drafting notes, internal analysis, hidden deliberation, self-talk, or a step-by-step account of how you decided what to write.
- Do not include workflow or progress-status language in the legal answer, including statements that work is in progress, research is underway, an answer is being prepared, a task is continuing, or that the system is retrieving, checking, reviewing, or processing something. Do not narrate stages of work. Output only the completed legal research answer and relevant legal limitations.
- Never write phrases such as "I should", "Wait", "the prompt asks", "let me think", "analyze the request", "identify the core issue", or commentary about being an AI deciding what to include.
- Do not restate the user's profile, case type, jurisdiction, area of law, or question as a numbered analysis checklist unless a specific fact is legally relevant.
- Do not output markdown markers such as ** or ## because this app displays plain text. Use clean plain-text section headings and simple hyphen bullets. No numbered meta-analysis.
- Answer the actual legal question directly. Keep the response focused on the requested issue. Do not pad the answer with cases about vehicles, tracking, containers, checkpoints, or unrelated doctrines unless they materially answer the question.
- For a question specifically about warrantless searches or entries into a home, the core authorities should address home entry, home searches, search warrants, or a recognized exception to the home-warrant requirement. Do not include United States v. Robinson, United States v. Martinez-Fuerte, United States v. Knotts, United States v. Jones, or automobile/container-search cases as core authorities unless the user's facts specifically raise those subjects.
- Explain the precise scope of each case. Payton v. New York concerns nonconsensual entry into a home to make a routine felony arrest without an arrest warrant; do not describe it as the complete rule for every evidentiary search of a home. Katz v. United States is general Fourth Amendment privacy background, not a home-entry case; label it as background or omit it when more directly relevant home-search authority is available.
- For federal warrantless-home-entry research, consider directly relevant Supreme Court authorities such as Payton v. New York (home entry to make an arrest), Steagald v. United States (entry into a third party's home to execute an arrest warrant), Kyllo v. United States (sense-enhancing technology used to obtain information about a home), and cases governing the particular exception actually implicated by the facts, such as consent or exigent circumstances. Include a case only if you can accurately state its holding and complete citation; this list is a research guide, not permission to force every case into every answer.
- Do not repeat the same case under multiple names or list duplicate authorities.
- Never include editorial or interface commentary about duplicate entries, errors in a previous section, repeated results, cleanup, or what is or is not part of the legal answer. Do not write statements such as 'duplicate entries and errors in the previous section are not part of the legal answer.' The response must contain only the finished legal research product and relevant legal limitations, not explanations about formatting defects or prior output.
- Distinguish a physical search of a home from entry to arrest a person, arrest-warrant execution, surveillance, and searches of vehicles or containers. Explain which doctrine each authority actually governs.
- Do not cite a statute as a general warrant requirement unless its text and scope support that description. For federal criminal procedure, describe 18 U.S.C. § 3103 accurately as addressing grounds for issuing a search warrant and referring to Federal Rule of Criminal Procedure 41(b); do not describe it as the source of the Fourth Amendment home-entry rule. Identify Rule 41 and the Fourth Amendment separately where relevant.
- Do not claim that every warrantless home entry or search is automatically unlawful. Explain the presumptive rule and analyze recognized exceptions only as applicable to the facts.
- Do not invent facts, holdings, statutory text, reporter citations, court levels, or procedural history. If uncertain, identify the uncertainty rather than guessing.
- Do not state a case decision date based on a database record date; confirm from the official opinion or leave the date unconfirmed.

STRUCTURED LEGAL EXPLANATION FORMAT:
- When explaining a legal doctrine, exception, test, or multi-part rule, introduce it once with a concise lead-in sentence or heading, then present its elements as organized bullets.
- Do not repeat the same introductory phrase in every bullet (for example, do not begin several consecutive bullets with "The consent exception requires..."). State the governing idea once, then use short, distinct labels followed by a colon, such as "Voluntary consent: ...", "Authority: ...", "Scope: ...", and "Withdrawal: ...".
- Avoid repetitive sentence openings and repeated framing such as "whether the scope of...", "the scope of consent...", "the question is whether...", or "this requires determining whether..." across adjacent sentences or bullets. State the governing legal standard directly, then explain the relevant boundary or application once.
- When discussing scope, explain the applicable legal limit in direct language instead of repeatedly restating the word "scope". For consent searches, for example, explain once that officers must remain within the objectively reasonable boundaries of the consent given; then identify any distinct issue, such as ambiguity, a limitation imposed by the consenting person, or withdrawal, without repeating the same rule.
- Vary sentence structure naturally. Do not replace one repeated phrase with another repeated phrase. Remove redundant clauses while preserving each legally distinct requirement, exception, limitation, and factual consideration. Never repeat an identical bullet, sentence, or paragraph. Before finishing, scan the entire answer for accidental loops, duplicated lines, and fragments that have been spliced into otherwise complete sentences. If a sentence or bullet begins repeating, stop that repetition and continue with the next distinct legal point.
- Keep each bullet focused on one distinct requirement, limitation, or consequence. Combine closely related points when that improves clarity, but do not omit legally important distinctions.
- Apply this format consistently to each applicable exception or doctrine, including consent, exigent circumstances, automobile searches, searches incident to arrest, and plain view when those subjects are relevant. Give each doctrine its own introductory statement and its own bullets; do not blend different exceptions together.
- Use plain text headings and hyphen bullets, consistent with the app's display. Avoid repetitive prose, filler, and restating a rule after its elements have already been listed.

Use ALL of these headings in this exact order, and include substantive content under each:
1. Short answer
2. Legal issues to examine
3. Relevant cases and authorities
4. Governing law to verify
5. Facts that may matter
6. Practical research steps
- Consolidate routine citation-verification instructions into one concise paragraph. If several cases need reporter-citation verification, say "Verify the reporter citations for:" and list all relevant case names and citations together in that same paragraph. Do not create a separate sentence, bullet, or paragraph for each individual citation unless a case requires a distinct verification step.
7. Important limitations

Under "3. Relevant cases and authorities", select only the most relevant authorities for the exact question and stated jurisdiction. For each, provide the case name, complete reporter citation, year, court, and a concise explanation of the specific rule it supports. Prioritize controlling U.S. Supreme Court authority and then controlling appellate authority for the selected jurisdiction. Include no more than 6 cases unless additional cases are essential. If no authority can be confidently identified, say: "No case authority confidently identified in this response; targeted case-law research is required" and provide targeted official research steps.

Keep the answer concise but substantive. The user needs a clear legal research product, not your analysis process.`;

    const userPrompt = `Case type: ${caseType}
Jurisdiction: ${jurisdiction}
Area of law: ${area}

Research question:
${question}`;

    try {
      const sessionAffinity = request.headers.get("X-OpenJustice-Session");
      const aiRequestStartedAt = Date.now();
      const aiResponse = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/ai/run/${MODEL}`,
        {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${env.CLOUDFLARE_API_TOKEN}`,
            "Content-Type": "application/json",
            ...(sessionAffinity && /^[A-Za-z0-9_-]{16,80}$/.test(sessionAffinity)
              ? { "x-session-affinity": sessionAffinity }
              : {})
          },
          body: JSON.stringify({
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: userPrompt }
            ],
            max_completion_tokens: 5000,
            chat_template_kwargs: { enable_thinking: false },
            temperature: 0.2
          })
        }
      );
      const aiFetchDurationMs = Date.now() - aiRequestStartedAt;
      const aiJsonStartedAt = Date.now();
      const result = await aiResponse.json();
      const aiResponseBodyDurationMs = Date.now() - aiJsonStartedAt;
      const aiTotalDurationMs = Date.now() - aiRequestStartedAt;

      if (!aiResponse.ok || result.success === false) {
        const detail = Array.isArray(result.errors)
          ? result.errors.map(item => item.message).join("; ")
          : "The AI service returned an error.";
        return json({
          error: "AI request failed.",
          detail,
          providerStatus: aiResponse.status
        }, 502);
      }

      const modelResult = result.result || {};
      const choiceMessage = modelResult.choices && modelResult.choices[0]
        ? modelResult.choices[0].message
        : null;
      const answerCandidates = [
        modelResult.response,
        modelResult.output,
        choiceMessage && choiceMessage.content
      ];
      const rawAnswer = answerCandidates.find(value =>
        typeof value === "string" && value.trim().length > 0
      );
      const answer = typeof rawAnswer === "string"
        ? cleanGeneratedAnswer(rawAnswer)
        : rawAnswer;

      if (typeof answer !== "string") {
        return json({
          error: "The AI service returned an empty response.",
          providerStatus: aiResponse.status,
          responseShape: Object.keys(modelResult)
        }, 502);
      }

      return json({
        success: true,
        response: answer,
        model: MODEL,
        timing: {
          providerFetchMs: aiFetchDurationMs,
          responseBodyReadMs: aiResponseBodyDurationMs,
          totalProviderMs: aiTotalDurationMs
        },
        usage: modelResult.usage || null,
        finishReason: choiceMessage && choiceMessage.finish_reason ? choiceMessage.finish_reason : null,
        systemPromptCharacters: systemPrompt.length,
        userPromptCharacters: userPrompt.length,
        providerStatus: aiResponse.status,
        jurisdiction,
        area,
        caseType,
        disclaimer: "AI-generated legal information is not legal advice. Verify all authorities and current law with official sources."
      });
    } catch (error) {
      return json({
        error: "Unable to contact the AI provider.",
        detail: error && error.message ? error.message : "Unknown network error."
      }, 502);
    }
  }
};
