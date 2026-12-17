import { lazy } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router'
import AppLayout from '../components/layout/AppLayout'

const HomePage = lazy(() => import('../pages/HomePage'))
const UploadPage = lazy(() => import('../pages/UploadPage'))
const JobPage = lazy(() => import('../pages/JobPage'))
const NotFoundPage = lazy(() => import('../pages/NotFoundPage'))

export default function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<HomePage />} />
          <Route path="upload" element={<UploadPage />} />
          <Route path="jobs/:jobId" element={<JobPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
