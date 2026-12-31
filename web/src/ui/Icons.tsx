import type { ComponentChildren } from "preact";

function Icon({
	children,
	size = 24,
}: {
	children: ComponentChildren;
	size?: number;
}) {
	return (
		<svg
			width={size}
			height={size}
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
			focusable="false"
		>
			{children}
		</svg>
	);
}

type Props = { size?: number };

const HEART =
	"M12 20.5S3.5 15.4 3.5 9.3A4.55 4.55 0 0 1 12 7a4.55 4.55 0 0 1 8.5 2.3c0 6.1-8.5 11.2-8.5 11.2z";

export const RewindIcon = ({ size }: Props) => (
	<Icon size={size}>
		<path d="M4 4v5h5" />
		<path d="M4.5 9A8 8 0 1 1 6 17.5" stroke-width="2.6" />
	</Icon>
);
export const CrossIcon = ({ size }: Props) => (
	<Icon size={size}>
		<path d="M6 6l12 12M18 6L6 18" stroke-width="3" />
	</Icon>
);
export const StarIcon = ({ size }: Props) => (
	<Icon size={size}>
		<path
			d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"
			fill="currentColor"
		/>
	</Icon>
);
export const HeartIcon = ({ size, outline }: Props & { outline?: boolean }) => (
	<Icon size={size}>
		<path d={HEART} fill={outline ? "none" : "currentColor"} />
	</Icon>
);
export const BoltIcon = ({ size }: Props) => (
	<Icon size={size}>
		<path d="M13.5 2.5L5 13.5h6l-.5 8L19 10.5h-6z" fill="currentColor" />
	</Icon>
);
export const HomeIcon = ({ size }: Props) => (
	<Icon size={size}>
		<path d="M3 11l9-7.5 9 7.5" />
		<path d="M5.5 9.5V20h13V9.5" />
		<path d="M10 20v-5.5h4V20" />
	</Icon>
);
export const ChatIcon = ({ size }: Props) => (
	<Icon size={size}>
		<path d="M21 11.5a8.5 7.8 0 0 1-12.3 7L3.5 20l1.7-4.3A7.8 7.8 0 1 1 21 11.5z" />
	</Icon>
);
export const UserIcon = ({ size }: Props) => (
	<Icon size={size}>
		<circle cx="12" cy="8" r="4" />
		<path d="M4.5 20.5c.8-4 3.8-6 7.5-6s6.7 2 7.5 6" />
	</Icon>
);
export const CloseIcon = ({ size }: Props) => (
	<Icon size={size}>
		<path d="M6 6l12 12M18 6L6 18" />
	</Icon>
);
export const BackIcon = ({ size }: Props) => (
	<Icon size={size}>
		<path d="M15 5l-7 7 7 7" stroke-width="2.6" />
	</Icon>
);
export const SendIcon = ({ size }: Props) => (
	<Icon size={size}>
		<path d="M4 4l17 8-17 8 3-8zM7 12h7" fill="none" />
	</Icon>
);
export const ExternalIcon = ({ size }: Props) => (
	<Icon size={size}>
		<path d="M14 4h6v6M20 4l-9 9M18 14v5H5V6h5" />
	</Icon>
);
export const ChevronIcon = ({ size, back }: Props & { back?: boolean }) => (
	<Icon size={size}>
		<path d={back ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
	</Icon>
);
export const CopyIcon = ({ size }: Props) => (
	<Icon size={size}>
		<path d="M9 9h11v11H9zM5 15H4V4h11v1" />
	</Icon>
);
export const PlusIcon = ({ size }: Props) => (
	<Icon size={size}>
		<path d="M12 5v14M5 12h14" />
	</Icon>
);
export const MinusIcon = ({ size }: Props) => (
	<Icon size={size}>
		<path d="M5 12h14" />
	</Icon>
);
export const PinIcon = ({ size }: Props) => (
	<Icon size={size}>
		<path
			d="M12 23C7 17 4.5 13.5 4.5 9.5a7.5 7.5 0 0 1 15 0C19.5 13.5 17 17 12 23z"
			fill="currentColor"
			stroke="#fff"
			stroke-width="1.4"
		/>
		<circle cx="12" cy="9.5" r="2.7" fill="#fff" stroke="none" />
	</Icon>
);
export const InfoIcon = ({ size }: Props) => (
	<Icon size={size}>
		<circle cx="12" cy="12" r="9.5" />
		<path d="M12 11v6M12 7.2v.1" />
	</Icon>
);
