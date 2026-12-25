import { Component, type ReactNode } from "react";

/** One service that fails to draw is that one's trouble: the others, and the bar, go on. */
export class Guard extends Component<
	{ readonly children: ReactNode; readonly instead: ReactNode; readonly onFail?: () => void },
	{ readonly failed: boolean }
> {
	override state = { failed: false };
	static getDerivedStateFromError() {
		return { failed: true };
	}
	override componentDidCatch() {
		this.props.onFail?.();
	}
	override render() {
		return this.state.failed ? this.props.instead : this.props.children;
	}
}
