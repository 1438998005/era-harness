import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import "./i18n/config"
import "./main.css"
import "./index.css"
import App from "./App.tsx"
import { installUiErrorHandlers } from "./services/ui-error-reporter"
import { initEraSkinPreset } from "./utils/eraSkin"

// 全局兜底要挂在首次渲染前：渲染期的同步异常也能被 window.onerror 接住
installUiErrorHandlers()
// 在首次渲染前应用侧栏皮肤，避免首帧先闪一下编辑器默认色
initEraSkinPreset()

createRoot(document.getElementById("root")!).render(
	<StrictMode>
		<App />
	</StrictMode>,
)
