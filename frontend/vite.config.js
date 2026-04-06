import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/accounts': 'http://localhost:80',
      '/transfers': 'http://localhost:80',
      '/fx': 'http://localhost:80',
      '/ledger': 'http://localhost:80',
      '/payroll': 'http://localhost:80',
      '/metrics': 'http://localhost:80',
    }
  }
})
