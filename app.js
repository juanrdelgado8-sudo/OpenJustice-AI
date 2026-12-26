const $ = id => document.getElementById(id);
const content = {
en:{
eyebrow:"LEARN BEFORE YOU ENTER THE COURTROOM",title:"Your first court appearance",intro:"Practice respectful courtroom communication in a fictional criminal initial appearance. Learn what common questions mean and how to ask for clarification.",trainingOnly:"Training simulation only.",notice:"This is not legal advice, a real court proceeding, or a script to use without considering your case and local rules. Procedures vary by court and jurisdiction.",setupTitle:"Set up your practice",setupDesc:"Use a fictional scenario. Do not enter real case details or private information.",jurisdiction:"Practice jurisdiction",language:"Practice language",start:"Start practice",practice:"PRACTICE SESSION",judge:"THE JUDGE",fictional:"Fictional training dialogue",listen:"Listen",choose:"Choose the response that best protects clear communication.",back:"Back",evaluate:"Evaluate response",next:"Next question",complete:"Practice complete",reportIntro:"Review what you learned. This score measures the training choices, not legal competence.",download:"Download practice report",restart:"Practice again",plainTitle:"Plain-language help",plainDesc:"Learn what courtroom phrases mean instead of memorizing words you may not understand.",accessTitle:"Language access",accessDesc:"Practice requesting a qualified court interpreter when you need one.",rightsTitle:"Rights awareness",rightsDesc:"The simulator flags decisions such as pleas, admissions, and waivers that require careful, case-specific advice.",footer:"Educational prototype. Not a lawyer, law firm, court, official transcript, or substitute for qualified legal counsel. Do not rely on simulated dialogue as a guaranteed statement of your rights or local procedure.",question:"Question",of:"of"
},
es:{
eyebrow:"APRENDA ANTES DE ENTRAR A LA SALA",title:"Su primera comparecencia ante el tribunal",intro:"Practique cómo comunicarse respetuosamente en una simulación ficticia de una comparecencia penal inicial. Aprenda el significado de preguntas comunes y cómo pedir aclaraciones.",trainingOnly:"Solo simulación educativa.",notice:"Esto no es asesoramiento legal, un procedimiento judicial real ni un guion para usar sin considerar su caso y las reglas locales. Los procedimientos varían según el tribunal y la jurisdicción.",setupTitle:"Prepare su práctica",setupDesc:"Use un escenario ficticio. No ingrese datos reales de un caso ni información privada.",jurisdiction:"Jurisdicción de práctica",language:"Idioma de práctica",start:"Comenzar práctica",practice:"SESIÓN DE PRÁCTICA",judge:"EL JUEZ",fictional:"Diálogo ficticio de entrenamiento",listen:"Escuchar",choose:"Elija la respuesta que favorece una comunicación clara.",back:"Atrás",evaluate:"Evaluar respuesta",next:"Siguiente pregunta",complete:"Práctica completada",reportIntro:"Revise lo aprendido. Esta puntuación evalúa las opciones de práctica, no su capacidad legal.",download:"Descargar informe",restart:"Practicar de nuevo",plainTitle:"Explicaciones sencillas",plainDesc:"Aprenda el significado de las expresiones judiciales en lugar de memorizar palabras que quizá no comprenda.",accessTitle:"Acceso lingüístico",accessDesc:"Practique cómo solicitar un intérprete judicial calificado cuando lo necesite.",rightsTitle:"Conocimiento de sus derechos",rightsDesc:"La simulación señala decisiones como declaraciones de culpabilidad, admisiones y renuncias que requieren asesoramiento cuidadoso y específico.",footer:"Prototipo educativo. No es abogado, bufete, tribunal, transcripción oficial ni sustituto de asesoramiento legal calificado. No confíe en el diálogo simulado como declaración garantizada de sus derechos o del procedimiento local.",question:"Pregunta",of:"de"
}
};
const scenarios = {
en:[
{q:"Good morning. Please state your name for the record.",a:[
["Good morning, Your Honor. My name is [full legal name].","good","Clear, respectful, and limited to the question. Use your actual name when required by the court."],
["Why do you need my name?","bad","This can sound confrontational. Courts generally need to identify the person appearing."],
["I refuse to answer anything.","caution","There may be situations where you should consult counsel before answering substantive questions, but routine identification is different. Ask your lawyer if unsure."]
]},
{q:"Do you understand why you are appearing today?",a:[
["Yes, Your Honor. I understand that this is an initial appearance.","good","A concise answer is appropriate if it is true. If you do not understand, ask the judge to explain."],
["I understand everything about the case.","caution","Do not overstate your understanding. An initial appearance may cover several matters you have not yet learned."],
["No, and I do not care.","bad","This does not help clarify the proceeding. A respectful request for explanation is more useful."]
]},
{q:"Do you understand the charge as it has been explained?",a:[
["I understand the allegation as explained, but I would like clarification before responding further.","good","This distinguishes understanding the accusation from admitting it. Do not treat this as a plea."],
["Yes, I did it.","bad","That may be an admission. Do not make admissions or enter a plea casually; ask for counsel and understand the consequences."],
["I refuse to listen.","bad","You need to understand what is happening. Ask for the charge to be explained or consult counsel."]
]},
{q:"Do you have an attorney?",a:[
["I do not currently have an attorney. I would like to request appointed counsel if I qualify.","good","This clearly asks the court to consider appointment based on eligibility. Procedures and financial criteria vary."],
["I will represent myself because lawyers are useless.","caution","Self-representation can carry serious risks. Courts may need to ensure any waiver of counsel is knowing and voluntary."],
["That is none of your business.","bad","The court may need to determine representation and explain available options."]
]},
{q:"Do you understand the conditions of release?",a:[
["I respectfully request clarification of each condition so I can understand and comply.","good","A clear request for explanation can help prevent accidental violations. Follow the written order."],
["Yes, even though I do not know what they mean.","bad","Do not say you understand conditions you do not understand. Ask for clarification."],
["I will follow whichever conditions I choose.","bad","Court-ordered conditions are not optional. Ask counsel or the court to explain any unclear term."]
]},
{q:"Do you need an interpreter or an accommodation to understand these proceedings?",a:[
["Yes, Your Honor. I request a qualified court interpreter in [language] so I can fully understand and participate.","good","This clearly identifies the language need. Ask the court how to arrange an interpreter; do not rely on an informal translator for official proceedings."],
["No, I will guess what is being said.","bad","Guessing can cause serious misunderstandings. Request language assistance if you need it."],
["My family member can interpret everything.","caution","Court rules may require a qualified interpreter. Ask the court to arrange an appropriate interpreter."]
]}
],
es:[
{q:"Buenos días. Indique su nombre para que conste en el acta.",a:[
["Buenos días, Su Señoría. Mi nombre es [nombre legal completo].","good","Es una respuesta clara, respetuosa y limitada a la pregunta. Use su nombre real cuando el tribunal lo solicite."],
["¿Por qué necesita mi nombre?","bad","Puede sonar confrontativo. Por lo general, el tribunal necesita identificar a la persona que comparece."],
["Me niego a contestar cualquier cosa.","caution","Puede haber situaciones en las que deba consultar a su abogado antes de responder preguntas sustantivas, pero la identificación básica es diferente."]
]},
{q:"¿Entiende por qué comparece hoy?",a:[
["Sí, Su Señoría. Entiendo que esta es una comparecencia inicial.","good","Una respuesta breve es apropiada si es verdadera. Si no entiende, pida una explicación."],
["Entiendo todo sobre el caso.","caution","No exagere lo que comprende. La comparecencia inicial puede incluir asuntos que todavía desconoce."],
["No, y no me importa.","bad","Esto no ayuda a aclarar el procedimiento. Es mejor pedir una explicación respetuosamente."]
]},
{q:"¿Entiende el cargo tal como se le ha explicado?",a:[
["Entiendo la acusación según se explicó, pero quisiera una aclaración antes de responder más.","good","Esto distingue entre comprender la acusación y admitirla. No equivale a declararse culpable."],
["Sí, lo hice.","bad","Esto podría considerarse una admisión. No admita hechos ni se declare culpable sin comprender las consecuencias y recibir asesoramiento."],
["Me niego a escuchar.","bad","Necesita comprender lo que sucede. Pida que le expliquen el cargo o consulte a su abogado."]
]},
{q:"¿Tiene abogado?",a:[
["Actualmente no tengo abogado. Quisiera solicitar un abogado designado por el tribunal si reúno los requisitos.","good","Solicita claramente que el tribunal evalúe su elegibilidad. Los requisitos varían."],
["Me representaré porque los abogados no sirven.","caution","La autorrepresentación puede implicar riesgos graves. El tribunal puede tener que verificar que cualquier renuncia a un abogado sea consciente y voluntaria."],
["Eso no es asunto suyo.","bad","El tribunal puede necesitar determinar quién lo representa y explicar las opciones disponibles."]
]},
{q:"¿Entiende las condiciones de su libertad?",a:[
["Solicito respetuosamente que me expliquen cada condición para poder comprenderla y cumplirla.","good","Pedir una explicación puede ayudar a evitar incumplimientos accidentales. Cumpla la orden escrita."],
["Sí, aunque no sé qué significan.","bad","No diga que entiende condiciones que no comprende. Pida una aclaración."],
["Cumpliré solo las condiciones que yo elija.","bad","Las condiciones ordenadas por el tribunal no son opcionales."]
]},
{q:"¿Necesita un intérprete o alguna adaptación para comprender este procedimiento?",a:[
["Sí, Su Señoría. Solicito un intérprete judicial calificado en [idioma] para poder comprender y participar plenamente.","good","Identifica claramente la necesidad de idioma. Pida al tribunal que coordine un intérprete calificado."],
["No, adivinaré lo que se dice.","bad","Adivinar puede causar malentendidos graves. Solicite ayuda lingüística si la necesita."],
["Un familiar puede interpretar todo.","caution","Las reglas del tribunal pueden exigir un intérprete calificado. Pida al tribunal que organice uno."]
]}
]
};
let lang="en", step=0, selected=null, results=[], questions=[];
const tr=k=>content[lang][k]||content.en[k];
function setLanguage(v){lang=v;document.documentElement.lang=v;document.querySelectorAll("[data-i18n]").forEach(el=>{const k=el.dataset.i18n;el.textContent=tr(k)});$("languageToggle").textContent=v==="en"?"Español":"English";if(!$("simulatorPanel").classList.contains("hidden"))renderQuestion();}
function start(){lang=$("language").value;setLanguage(lang);step=0;selected=null;results=[];questions=scenarios[lang];$("setupPanel").classList.add("hidden");$("reportPanel").classList.add("hidden");$("simulatorPanel").classList.remove("hidden");$("scenarioTitle").textContent=lang==="en"?"Criminal initial appearance":"Comparecencia penal inicial";renderQuestion();window.scrollTo({top:$("simulatorPanel").offsetTop-10,behavior:"smooth"});}
function renderQuestion(){const q=questions[step];selected=null;$("judgePrompt").textContent=q.q;$("answers").innerHTML="";q.a.forEach((a,i)=>{const b=document.createElement("button");b.className="answer";b.textContent=a[0];b.onclick=()=>{selected=i;document.querySelectorAll(".answer").forEach((x,j)=>x.classList.toggle("selected",j===i));$("feedback").classList.add("hidden");$("evaluateBtn").disabled=false;};$("answers").appendChild(b)});$("feedback").classList.add("hidden");$("evaluateBtn").classList.remove("hidden");$("nextBtn").classList.add("hidden");$("evaluateBtn").disabled=true;$("backBtn").disabled=step===0;$("progressLabel").textContent=`${tr("question")} ${step+1} ${tr("of")} ${questions.length}`;$("progressBar").style.width=`${(step/questions.length)*100}%`;}
function evaluate(){if(selected===null)return;const a=questions[step].a[selected];results[step]={choice:a[0],grade:a[1],explanation:a[2]};const f=$("feedback");f.className="feedback "+(a[1]==="good"?"":a[1]==="caution"?"caution":"bad");f.innerHTML=`<strong>${a[1]==="good"?(lang==="en"?"Good response":"Buena respuesta"):a[1]==="caution"?(lang==="en"?"Use caution":"Precaución"):(lang==="en"?"Needs improvement":"Necesita mejorar")}</strong>${a[2]}`;$("evaluateBtn").classList.add("hidden");$("nextBtn").classList.remove("hidden");$("nextBtn").textContent=step===questions.length-1?(lang==="en"?"View report":"Ver informe"):tr("next");}
function next(){if(step<questions.length-1){step++;renderQuestion()}else{showReport()}}
function showReport(){$("simulatorPanel").classList.add("hidden");$("reportPanel").classList.remove("hidden");const good=results.filter(x=>x.grade==="good").length;$("score").textContent=`${good} / ${questions.length}`;$("progressBar").style.width="100%";$("reportItems").innerHTML=results.map((r,i)=>`<div class="report-row"><strong>${i+1}. ${escapeHtml(questions[i].q)}</strong><p><b>${lang==="en"?"Your choice:":"Su respuesta:"}</b> ${escapeHtml(r.choice)}</p><p><b>${lang==="en"?"Feedback:":"Comentario:"}</b> ${escapeHtml(r.explanation)}</p></div>`).join("");window.scrollTo({top:$("reportPanel").offsetTop-10,behavior:"smooth"});}
function escapeHtml(s){return s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function download(){const good=results.filter(x=>x.grade==="good").length;const lines=["OpenJustice AI — Courtroom Practice Report","Training only; not legal advice or an official court record.","",`Score: ${good}/${questions.length}`,"",...results.flatMap((r,i)=>[`${i+1}. ${questions[i].q}`,`Choice: ${r.choice}`,`Feedback: ${r.explanation}`,""])];const blob=new Blob([lines.join("\n")],{type:"text/plain;charset=utf-8"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="openjustice-practice-report.txt";a.click();URL.revokeObjectURL(a.href);}
function speak(){const text=$("judgePrompt").textContent;if(!("speechSynthesis"in window)){alert("Text-to-speech is not supported in this browser.");return;}speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(text);u.lang=lang==="es"?"es-US":"en-US";speechSynthesis.speak(u);}
$("startBtn").onclick=start;$("evaluateBtn").onclick=evaluate;$("nextBtn").onclick=next;$("backBtn").onclick=()=>{if(step>0){step--;renderQuestion()}};$("restartBtn").onclick=()=>{$("reportPanel").classList.add("hidden");$("setupPanel").classList.remove("hidden");};$("downloadBtn").onclick=download;$("speakBtn").onclick=speak;$("languageToggle").onclick=()=>{const v=lang==="en"?"es":"en";$("language").value=v;setLanguage(v);};
if("serviceWorker"in navigator && location.protocol.startsWith("http"))window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));