import { render, screen } from '@testing-library/react'
import { HashRouter } from 'react-router-dom'
import App from './App'

describe('App smoke test', () => {
  it('renders the app shell', () => {
    render(
      <HashRouter>
        <App />
      </HashRouter>,
    )
    expect(screen.getByRole('heading', { name: 'Spindex', level: 1 })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'What do I own?', level: 2 })).toBeInTheDocument()
    expect(screen.getByText(/trademark of Zink Media/i)).toBeInTheDocument()
  })
})
