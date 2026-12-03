import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, Routes, Route } from 'react-router-dom'
import './index.css'
import { HomePage } from '@/pages/HomePage'
import { CalculatorPage } from '@/pages/CalculatorPage'
import { LearnPage } from '@/pages/LearnPage'
import { PerformancePage } from '@/pages/PerformancePage'
import { CR3Page } from '@/pages/CR3Page'
import { PracticePage } from '@/pages/PracticePage'
import { VfrChartPage } from '@/pages/VfrChartPage'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/calculator" element={<CalculatorPage />} />
        <Route path="/learn" element={<LearnPage />} />
        <Route path="/performance" element={<PerformancePage />} />
        <Route path="/cr3" element={<CR3Page />} />
        <Route path="/practice" element={<PracticePage />} />
        <Route path="/vfr" element={<VfrChartPage />} />
      </Routes>
    </HashRouter>
  </StrictMode>,
)
