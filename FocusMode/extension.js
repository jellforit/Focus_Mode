const vscode = require("vscode");
const fs = require("fs");
const path = require("path");

let isFocusMode = false;
let previousSettings = {};
let timerInterval = null;
let statusBar = null;
let remainingSeconds = 0;
let totalSeconds = 0;
let sessionStartTime = null;

function activate(context) {
    statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    statusBar.text = "Focus Mode";
    statusBar.command = "focusMode.toggle";
    statusBar.hide();
    context.subscriptions.push(statusBar);

    // Фокус мод вкл\выкл
    const toggleCmd = vscode.commands.registerCommand("focusMode.toggle", async () => {
        const config = vscode.workspace.getConfiguration();

        if (!isFocusMode) {
            previousSettings = {
                theme: config.get("workbench.colorTheme"),
                fontSize: config.get("editor.fontSize"),
                showTabs: config.get("workbench.editor.showTabs")
            };

            const theme = config.get("focusMode.theme") || "Default Dark+";
            const fontBoost = config.get("focusMode.fontBoost") || 2;                   

            const timeInput = await vscode.window.showInputBox({
                prompt: "Введите время Focus Mode в формате ММ:СС (например 25:00) или оставьте пустым для безлимита"
            });

            if (timeInput) {
                const match = timeInput.match(/^(\d{1,2}):(\d{2})$/);
                if (match) {
                    remainingSeconds = parseInt(match[1]) * 60 + parseInt(match[2]);
                    totalSeconds = remainingSeconds;
                } else {
                    vscode.window.showErrorMessage("Неверный формат времени. Используйте ММ:СС.");
                    return;
                }
            } else {
                remainingSeconds = 0;
                totalSeconds = 0;
            }

            await vscode.commands.executeCommand("workbench.action.closePanel");
            await vscode.commands.executeCommand("workbench.action.closeSidebar");

            await config.update("workbench.colorTheme", theme, true);
            await config.update("editor.fontSize", previousSettings.fontSize + fontBoost, true);
            await config.update("workbench.editor.showTabs", false, true);

            isFocusMode = true;
            sessionStartTime = new Date();
            statusBar.show();
            updateStatusBarProgress();
            showTempMessage("Focus Mode включён");

            if (totalSeconds > 0) {
                timerInterval = setInterval(() => {
                    remainingSeconds--;
                    if (remainingSeconds <= 0) {
                        vscode.commands.executeCommand("focusMode.toggle");
                    } else {
                        updateStatusBarProgress();
                    }
                }, 1000);
            }

        } else {
            await vscode.commands.executeCommand("workbench.action.togglePanel");
            await vscode.commands.executeCommand("workbench.action.toggleSidebarVisibility");

            await config.update("workbench.colorTheme", previousSettings.theme, true);
            await config.update("editor.fontSize", previousSettings.fontSize, true);
            await config.update("workbench.editor.showTabs", previousSettings.showTabs, true);

            isFocusMode = false;
            statusBar.hide();

            if (timerInterval) {
                clearInterval(timerInterval);
                timerInterval = null;
            }

            saveFocusSession();
            showTempMessage("Focus Mode выключен");
        }
    });

    // История фокус мода
    const historyCmd = vscode.commands.registerCommand("focusMode.showHistory", async () => {
        const history = loadFocusHistory();
        if (history.length === 0) {
            showTempMessage("История Focus Mode пуста");
            return;
        }

        const formatted = history
            .slice(-10)
            .map(s => `${s.date} | ${s.duration} Mин | ${s.label}`)
            .join("\n____________________________________________\n");

        showTempMessage("История Focus Mode:\n" + formatted, 7000);
    });

    // Очистка истории
    const clearCmd = vscode.commands.registerCommand("focusMode.clearHistory", async () => {
        const filePath = getHistoryFilePath();
        if (fs.existsSync(filePath)) {
            fs.writeFileSync(filePath, "[]");
            showTempMessage("История Focus Mode очищена");
        } else {
            showTempMessage("История уже пуста");
        }
    });

    context.subscriptions.push(toggleCmd, historyCmd, clearCmd);
}

function updateStatusBarProgress() {
    if (totalSeconds === 0) {
        statusBar.text = `Focus Mode (∞)`;
        return;
    }

    const progress = (totalSeconds - remainingSeconds) / totalSeconds;
    const barLength = 10;
    const filled = Math.floor(progress * barLength);
    const empty = barLength - filled;
    const bar = '█'.repeat(filled) + '─'.repeat(empty);

    const minutes = Math.floor(remainingSeconds / 60);
    const seconds = remainingSeconds % 60;
    statusBar.text = ` [${bar}] ${minutes} мин ${seconds < 10 ? "0" : ""}${seconds} сек`;
}

// Исчезающее уведомление
function showTempMessage(message, duration = 3000) {
    vscode.window.showInformationMessage(message).then(item => {});
    setTimeout(() => {
        vscode.commands.executeCommand("workbench.action.closeMessages");
    }, duration);
}


// История фокус мода
function saveFocusSession() {
    if (!sessionStartTime) return;
    const now = new Date();
    const durationMin = Math.round((now - sessionStartTime) / 60000);
    const dateStr = now.toLocaleString();
    const history = loadFocusHistory();
    history.push({
        date: dateStr,
        duration: durationMin,
        label: durationMin >= 60 ? "Длинная сессия" : "Короткая сессия"
    });
    fs.writeFileSync(getHistoryFilePath(), JSON.stringify(history, null, 2));
}   

function loadFocusHistory() {
    const filePath = getHistoryFilePath();
    if (!fs.existsSync(filePath)) return [];
    try {
        return JSON.parse(fs.readFileSync(filePath, "utf8"));
    } catch {
        return [];
    }
}

function getHistoryFilePath() {
    const filePath = path.join(__dirname, "focus-history.json");
    if (!fs.existsSync(filePath)) fs.writeFileSync(filePath, "[]");
    return filePath;
}

function deactivate() {
    if (timerInterval) clearInterval(timerInterval);
    if (statusBar) statusBar.dispose();
}

module.exports = { activate, deactivate };