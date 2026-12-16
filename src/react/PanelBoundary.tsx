/** Catches errors inside a React dock panel and shows the panel fallback. */

import React from 'react';

export class PanelBoundary extends React.Component<React.PropsWithChildren<{ fallback: string }>, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <span role="alert">{this.props.fallback}</span> : this.props.children;
  }
}
