import html2canvas from 'html2canvas';

// --- DOM Elements ---
const urlInput = document.getElementById('url-input');
const loadBtn = document.getElementById('load-btn');
const iframe = document.getElementById('target-iframe');
const browserUrl = document.getElementById('browser-url');
const proxyBtn = document.getElementById('proxy-btn');
const proxyStatus = document.getElementById('proxy-status');

const startAgentBtn = document.getElementById('start-agent-btn');
const stopAgentBtn = document.getElementById('stop-agent-btn');
const clickOverlay = document.getElementById('click-overlay');

const aiGoal = document.getElementById('ai-goal');
const aiAction = document.getElementById('ai-action');
const aiThinking = document.getElementById('ai-thinking');
const imagePreview = document.getElementById('image-preview');
const previewCtx = imagePreview.getContext('2d');

// --- State ---
let isAgentRunning = false;
let conversationHistory = [];
const MAX_HISTORY = 6;
const PROXIES = [
    { name: 'Direct', url: null },
    { name: 'thingproxy.freeboard.io', url: 'https://thingproxy.freeboard.io/fetch/' }
];
let currentProxyIndex = 0;

// --- Event Listeners ---
loadBtn.addEventListener('click', loadUrl);
startAgentBtn.addEventListener('click', startAgent);
stopAgentBtn.addEventListener('click', stopAgent);

proxyBtn.addEventListener('click', () => {
    currentProxyIndex = (currentProxyIndex + 1) % PROXIES.length;
    proxyStatus.textContent = `Proxy: ${PROXIES[currentProxyIndex].name}`;
    loadUrl();
});

iframe.addEventListener('load', () => {
    try {
        const url = iframe.contentWindow.location.href;
        if (url !== 'about:blank') {
            browserUrl.textContent = url;
        }
    } catch (e) {
        // When a proxied URL is loaded, its origin is different.
        // We'll display the original requested URL instead of the proxied one.
        browserUrl.textContent = urlInput.value;
    }
});

// --- Functions ---
function loadUrl() {
    let url = urlInput.value.trim();
    if (!url.startsWith('http')) {
        url = 'https://' + url;
    }
    
    const proxy = PROXIES[currentProxyIndex].url;
    const finalUrl = proxy ? proxy + url : url;
    
    console.log(`Loading URL: ${finalUrl}`);
    iframe.src = finalUrl;
}

async function startAgent() {
    isAgentRunning = true;
    startAgentBtn.disabled = true;
    stopAgentBtn.disabled = false;
    aiGoal.textContent = "Explore the page and describe what you see.";
    aiThinking.textContent = "Starting up...";
    conversationHistory = [];
    agentLoop();
}

function stopAgent() {
    isAgentRunning = false;
    startAgentBtn.disabled = false;
    stopAgentBtn.disabled = true;
    aiThinking.textContent = "Stopped by user.";
}

async function agentLoop() {
    if (!isAgentRunning) return;

    try {
        aiThinking.textContent = "Capturing screen...";
        const imageDataUrl = await captureIframeContent();
        if (!imageDataUrl) {
            aiThinking.textContent = "Failed to capture content. Try a different proxy.";
            stopAgent();
            return;
        }
        
        // Display preview
        const img = new Image();
        img.onload = () => {
            imagePreview.width = img.width;
            imagePreview.height = img.height;
            previewCtx.drawImage(img, 0, 0);
        };
        img.src = imageDataUrl;

        aiThinking.textContent = "Analyzing image and deciding next action...";
        const aiResponse = await getAIAction(imageDataUrl);

        if (aiResponse) {
            await executeAction(aiResponse);
            aiAction.textContent = `${aiResponse.action} - ${aiResponse.details || aiResponse.reason || ''}`;
            aiThinking.textContent = `Thought: ${aiResponse.thought}`;
        } else {
            aiAction.textContent = "AI could not decide on an action.";
        }

    } catch (error) {
        console.error("Agent loop error:", error);
        aiThinking.textContent = `Error: ${error.message}`;
        stopAgent();
        return;
    }

    // Continue the loop
    setTimeout(agentLoop, 5000); // Wait 5 seconds before next action
}

async function captureIframeContent() {
    const proxy = PROXIES[currentProxyIndex].url;
    const commonOptions = {
        useCORS: true,
        allowTaint: true,
        scale: 0.5 // Reduce size for faster processing
    };

    try {
        // First, attempt capture directly. This is fastest and works for same-origin content.
        console.log("Attempting capture without proxy...");
        const canvas = await html2canvas(iframe.contentWindow.document.body, commonOptions);
        console.log("Capture successful without proxy.");
        return canvas.toDataURL('image/jpeg', 0.8);
    } catch (e) {
        console.warn("Capture without proxy failed, trying with proxy if available.", e);
        // If it fails and a proxy is selected, try again with the proxy.
        // The proxy helps fetch cross-origin resources (images, fonts) inside the iframe.
        if (proxy) {
            try {
                console.log(`Attempting capture with proxy: ${proxy}`);
                const canvas = await html2canvas(iframe.contentWindow.document.body, { ...commonOptions, proxy });
                console.log("Capture successful with proxy.");
                return canvas.toDataURL('image/jpeg', 0.8);
            } catch (proxyError) {
                console.error(`Capture with proxy ${proxy} also failed:`, proxyError);
                alert("Could not capture iframe content even with a proxy. The site might be too complex, or the proxy could be down.");
                return null;
            }
        } else {
             alert("Could not capture iframe content. This is likely due to cross-origin restrictions. Please try loading the URL with a proxy.");
             return null;
        }
    }
}

async function getAIAction(imageDataUrl) {
    const systemPrompt = `You are a web browsing assistant. Your goal is to explore the given webpage screenshot and decide on the next action.
    Analyze the image and determine a logical next step. This could be clicking a button, link, or just describing what you see if you're unsure.
    Respond with a JSON object with the following structure:
    {
      "thought": "A brief explanation of your reasoning.",
      "action": "click" | "scroll" | "type" | "observe",
      "selector": "A CSS selector for the element to interact with (for 'click' or 'type'). Null for 'observe'.",
      "details": "Text to type, or scroll direction ('up', 'down').",
      "reason": "Describe what you see on the page (for 'observe').",
      "x": "X coordinate for click, from 0 to 1",
      "y": "Y coordinate for click, from 0 to 1"
    }
    - If you click, provide both selector and coordinates (x, y) from 0.0 to 1.0.
    - If you are just observing, set action to "observe" and describe the page in the "reason" field.`;

    const userMessage = {
        role: "user",
        content: [
            { type: "text", text: "Here is the current view of the page. What is your next action?" },
            { type: "image_url", image_url: { url: imageDataUrl } },
        ],
    };
    
    conversationHistory.push(userMessage);
    if (conversationHistory.length > MAX_HISTORY) {
        conversationHistory = conversationHistory.slice(-MAX_HISTORY);
    }

    try {
        const completion = await websim.chat.completions.create({
            messages: [
                { role: "system", content: systemPrompt },
                ...conversationHistory,
            ],
            json: true,
        });

        const result = JSON.parse(completion.content);
        conversationHistory.push({ role: 'assistant', content: completion.content });
        return result;
    } catch (error) {
        console.error("AI completion error:", error);
        aiThinking.textContent = "Error communicating with AI.";
        return null;
    }
}

async function executeAction(res) {
    if (!iframe.contentWindow) return;
    
    const doc = iframe.contentWindow.document;

    switch (res.action) {
        case 'click':
            if (res.selector) {
                 const el = doc.querySelector(res.selector);
                 if (el) {
                    el.style.outline = "3px solid red";
                    setTimeout(() => { el.style.outline = ""; }, 2000);
                    el.click();
                 } else {
                    console.warn("AI wanted to click a selector that was not found:", res.selector);
                    clickAtCoords(res.x, res.y);
                 }
            } else if (res.x !== undefined && res.y !== undefined) {
                 clickAtCoords(res.x, res.y);
            }
            break;
        case 'type':
            if (res.selector && res.details) {
                const inputEl = doc.querySelector(res.selector);
                if (inputEl) {
                    inputEl.value = res.details;
                }
            }
            break;
        case 'scroll':
            iframe.contentWindow.scrollBy(0, res.details === 'up' ? -300 : 300);
            break;
        case 'observe':
            // Do nothing, just observe
            break;
    }
}

function clickAtCoords(x, y) {
    // Show a visual indicator for the click
    const clickIndicator = document.createElement('div');
    clickIndicator.style.position = 'absolute';
    clickIndicator.style.left = `${x * 100}%`;
    clickIndicator.style.top = `${y * 100}%`;
    clickIndicator.style.width = '20px';
    clickIndicator.style.height = '20px';
    clickIndicator.style.border = '2px solid red';
    clickIndicator.style.borderRadius = '50%';
    clickIndicator.style.transform = 'translate(-50%, -50%)';
    clickIndicator.style.backgroundColor = 'rgba(255, 0, 0, 0.3)';
    clickIndicator.style.transition = 'opacity 0.5s ease';
    clickIndicator.style.opacity = '1';
    
    clickOverlay.appendChild(clickIndicator);

    setTimeout(() => {
        clickIndicator.style.opacity = '0';
        setTimeout(() => clickOverlay.removeChild(clickIndicator), 500);
    }, 1000);

    // Try to find an element at the coordinates and click it
    const realX = x * iframe.clientWidth;
    const realY = y * iframe.clientHeight;
    const clickedEl = iframe.contentWindow.document.elementFromPoint(realX, realY);
    if (clickedEl) {
        clickedEl.click();
    }
}

// Initial load
loadUrl();