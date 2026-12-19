async function prepareLookup() {
  const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
  if (!tab?.url) return;
  const {protocol, hostname} = new URL(tab.url);
  if (!["https:", "http:"].includes(protocol) || hostname.length > 253 ||
      hostname.split(".").some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))) return;

  document.querySelector("p").textContent = hostname;
  const link = document.querySelector("a");
  link.href = "vault-lookup://search/" + hostname;
  link.hidden = false;
}

prepareLookup().catch(() => {});
