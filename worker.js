const ACCOUNT_ID = "cb767e22c798a13494a7e9b76f721e9e";
const MODEL = "@cf/zai-org/glm-4.7-flash";
const ALLOWED_ORIGIN = "*";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Cache-Control": "no-store"
    }
  });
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
          "Access-Control-Allow-Headers": "Content-Type",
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
        const casePattern = /\b([A-Z][A-Za-z’'.&-]*(?:\s+[A-Z][A-Za-z’'.&-]*){0,5}\s+v\.\s+[A-Z][A-Za-z’'.&-]*(?:\s+[A-Z][A-Za-z’'.&-]*){0,6})(?:\s*\((\d{4})\))?/g;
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
        if (citations.length === 0 && caseLeads.length > 0) {
          for (const lead of caseLeads) {
            const query = 'caseName:"' + lead.name + '"' +
              (lead.year ? " AND dateFiled:[" + lead.year + "-01-01 TO " + lead.year + "-12-31]" : "");
            const searchUrl = "https://www.courtlistener.com/api/rest/v4/search/?" +
              new URLSearchParams({ q: query, type: "o" }).toString();
            const searchResponse = await fetch(searchUrl, {
              headers: { "Authorization": `Token ${env.COURTLISTENER_API_TOKEN}` }
            });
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

Format your answer with ALL of these headings, in this exact order. Do not stop after the first two headings:
1. Short answer
2. Legal issues to examine
3. Relevant cases and authorities
4. Governing law to verify
5. Facts that may matter
6. Practical research steps
7. Important limitations

The section "3. Relevant cases and authorities" is required for every legal research answer. Identify the most relevant leading cases for the stated jurisdiction and legal issue when you can do so reliably. For each case, give the case name, complete standard reporter citation, year, court, and one brief sentence explaining the precise legal principle for which it is relevant. Prioritize controlling U.S. Supreme Court or controlling federal appellate/state supreme court authority for the selected jurisdiction. Do not list unrelated cases merely to fill space. If you cannot confidently identify a relevant case or its citation, say "No case authority confidently identified in this response; targeted case-law research is required" and list the exact case-law search terms or official source to use. Never invent or guess a case or citation. Keep the full answer substantive and complete; do not return only a short answer and issue list.

When suggesting authorities, name the official source or database to consult. Prefer complete standard reporter citations in the format described above. Provide a citation only when you are confident it is real; otherwise label it as an incomplete research lead and state exactly what citation details need verification.`;

    const userPrompt = `Case type: ${caseType}
Jurisdiction: ${jurisdiction}
Area of law: ${area}

Research question:
${question}`;

    try {
      const aiResponse = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/ai/run/${MODEL}`,
        {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${env.CLOUDFLARE_API_TOKEN}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: userPrompt }
            ],
            max_tokens: 3000,
            temperature: 0.2
          })
        }
      );

      const result = await aiResponse.json();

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
        choiceMessage && choiceMessage.content,
        choiceMessage && choiceMessage.reasoning
      ];
      const answer = answerCandidates.find(value =>
        typeof value === "string" && value.trim().length > 0
      );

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
