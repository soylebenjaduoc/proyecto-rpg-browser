import type { ChatMessage } from '@shared/data';

const MAX_MESSAGES = 50;

let initialized = false;
let currentOnSend: ((text: string) => void) | null = null;
let currentOnNameChange: ((name: string) => void) | null = null;

let containerEl: HTMLDivElement | null = null;
let messagesEl: HTMLDivElement | null = null;
let statusDotEl: HTMLSpanElement | null = null;
let statusTextEl: HTMLSpanElement | null = null;
let nameInputEl: HTMLInputElement | null = null;
let chatInputEl: HTMLInputElement | null = null;

function trimMessages(): void {
  if (!messagesEl) return;
  while (messagesEl.children.length > MAX_MESSAGES) {
    messagesEl.removeChild(messagesEl.firstChild as Node);
  }
}

export function initChatUI(
  onSend: (text: string) => void,
  initialName = '',
  onNameChange?: (name: string) => void
): () => void {
  currentOnSend = onSend;
  currentOnNameChange = onNameChange ?? null;

  if (!initialized) {
    initialized = true;

    const container = document.createElement('div');
    container.id = 'chat-container';
    container.style.cssText = `
      position: fixed;
      bottom: 8px;
      left: 8px;
      width: 280px;
      background: rgba(15, 23, 42, 0.78);
      color: #f8fafc;
      border: 1px solid rgba(148, 163, 184, 0.25);
      border-radius: 6px;
      padding: 6px 8px;
      pointer-events: auto;
      font-family: system-ui, sans-serif;
      font-size: 13px;
      z-index: 100;
      box-sizing: border-box;
    `;

    const header = document.createElement('div');
    header.style.cssText = `
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      border-bottom: 1px solid rgba(148, 163, 184, 0.25);
      padding-bottom: 4px;
      margin-bottom: 6px;
    `;

    const statusWrap = document.createElement('div');
    statusWrap.style.cssText = 'display: flex; align-items: center; gap: 5px; font-size: 11px; color: #cbd5e1;';

    const statusDot = document.createElement('span');
    statusDot.style.cssText = 'width: 8px; height: 8px; border-radius: 50%; background: #94a3b8; display: inline-block;';

    const statusText = document.createElement('span');
    statusText.textContent = 'Conectando...';

    statusWrap.appendChild(statusDot);
    statusWrap.appendChild(statusText);

    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.maxLength = 20;
    nameInput.placeholder = 'Tu nombre';
    nameInput.value = initialName;
    nameInput.style.cssText = `
      width: 115px;
      padding: 2px 5px;
      font-size: 11px;
      border: 1px solid rgba(148, 163, 184, 0.3);
      border-radius: 3px;
      background: rgba(30, 41, 59, 0.9);
      color: #f8fafc;
      outline: none;
    `;

    header.appendChild(statusWrap);
    header.appendChild(nameInput);

    const messages = document.createElement('div');
    messages.id = 'chat-messages';
    messages.style.cssText = `
      height: 140px;
      overflow-y: auto;
      margin-bottom: 6px;
      display: flex;
      flex-direction: column;
      gap: 3px;
    `;

    const inputWrapper = document.createElement('div');
    inputWrapper.style.cssText = 'display: flex; gap: 4px;';

    const input = document.createElement('input');
    input.id = 'chat-input';
    input.type = 'text';
    input.maxLength = 200;
    input.placeholder = 'Escribe un mensaje...';
    input.style.cssText = `
      flex: 1;
      padding: 4px 6px;
      font-size: 13px;
      border: 1px solid rgba(148, 163, 184, 0.3);
      border-radius: 4px;
      background: rgba(30, 41, 59, 0.95);
      color: #fff;
      outline: none;
    `;

    const sendBtn = document.createElement('button');
    sendBtn.type = 'button';
    sendBtn.textContent = 'Enviar';
    sendBtn.style.cssText = `
      padding: 4px 10px;
      background: #3b82f6;
      color: #fff;
      border: none;
      border-radius: 4px;
      font-size: 12px;
      cursor: pointer;
    `;

    const submitChat = () => {
      const text = input.value.trim();
      if (text && currentOnSend) {
        currentOnSend(text);
        input.value = '';
      }
    };

    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        submitChat();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        input.blur();
      }
    });

    nameInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault();
        nameInput.blur();
      }
    });

    nameInput.addEventListener('change', () => {
      const next = nameInput.value.trim();
      if (next && currentOnNameChange) {
        currentOnNameChange(next);
      }
    });

    sendBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      submitChat();
    });

    // Quita foco al hacer click fuera del chat (por ejemplo en el canvas)
    document.addEventListener('pointerdown', (e) => {
      if (containerEl && e.target instanceof Node && !containerEl.contains(e.target)) {
        if (document.activeElement === input) input.blur();
        if (document.activeElement === nameInput) nameInput.blur();
      }
    });

    inputWrapper.appendChild(input);
    inputWrapper.appendChild(sendBtn);
    container.appendChild(header);
    container.appendChild(messages);
    container.appendChild(inputWrapper);
    document.body.appendChild(container);

    containerEl = container;
    messagesEl = messages;
    statusDotEl = statusDot;
    statusTextEl = statusText;
    nameInputEl = nameInput;
    chatInputEl = input;
  } else if (nameInputEl && initialName && !nameInputEl.value) {
    nameInputEl.value = initialName;
  }

  return () => {
    if (currentOnSend === onSend) {
      currentOnSend = null;
    }
  };
}

export function addChatMessage(msg: ChatMessage): void {
  if (!messagesEl) return;
  const msgDiv = document.createElement('div');
  msgDiv.style.cssText = 'font-size: 13px; color: #f1f5f9; word-break: break-word; line-height: 1.3;';

  const nameSpan = document.createElement('strong');
  nameSpan.style.color = '#93c5fd';
  nameSpan.textContent = `${msg.name}: `;

  const textSpan = document.createElement('span');
  textSpan.textContent = msg.text;

  msgDiv.appendChild(nameSpan);
  msgDiv.appendChild(textSpan);
  messagesEl.appendChild(msgDiv);
  trimMessages();
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

export function addSystemMessage(text: string): void {
  if (!messagesEl) return;
  const msgDiv = document.createElement('div');
  msgDiv.style.cssText = 'font-size: 12px; color: #94a3b8; font-style: italic; word-break: break-word;';
  msgDiv.textContent = text;
  messagesEl.appendChild(msgDiv);
  trimMessages();
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

export function setConnectionStatus(connected: boolean): void {
  if (statusDotEl) {
    statusDotEl.style.background = connected ? '#22c55e' : '#ef4444';
  }
  if (statusTextEl) {
    statusTextEl.textContent = connected ? 'Online' : 'Offline';
  }
}

export function isChatInputFocused(): boolean {
  const active = document.activeElement;
  return active === chatInputEl || active === nameInputEl;
}
