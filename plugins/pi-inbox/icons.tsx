// The icons Pi's page doesn't export. Google Material Symbols, Apache-2.0.

import type { SVGProps } from "react";

const icon = (path: string, viewBox = "0 -960 960 960") =>
	function Icon(props: SVGProps<SVGSVGElement>) {
		const named = props["aria-label"] !== undefined;
		return (
			// biome-ignore lint/a11y/noSvgWithoutTitle: named by `aria-label`, or hidden.
			<svg
				fill="currentColor"
				height={20}
				viewBox={viewBox}
				width={20}
				{...props}
				{...(named ? { role: "img" } : { "aria-hidden": true })}
			>
				<path d={path} />
			</svg>
		);
	};

export const StarIcon = icon(
	"m352-293 128-76 129 76-34-144 111-95-147-13-59-137-59 137-147 13 112 95-34 144ZM243-144l63-266L96-589l276-24 108-251 108 252 276 23-210 179 63 266-237-141-237 141Zm237-333Z",
);
export const AttachFileIcon = icon(
	"M696-312q0 89.86-63.07 152.93Q569.86-96 480-96q-91 0-153.5-65.5T264-319v-389q0-65 45.5-110.5T420-864q66 0 111 48t45 115v365q0 40.15-27.93 68.07Q520.15-240 480-240q-41 0-68.5-29.09T384-340v-380h72v384q0 10.4 6.8 17.2 6.8 6.8 17.2 6.8 10.4 0 17.2-6.8 6.8-6.8 6.8-17.2v-372q0-35-24.5-59.5T419.8-792q-35.19 0-59.5 25.5Q336-741 336-706v394q0 60 42 101.5T480-168q60 1 102-43t42-106v-403h72v408Z",
);
export const MarkEmailUnreadIcon = icon(
	"M168-192q-29.7 0-50.85-21.16Q96-234.32 96-264.04v-432.24Q96-726 117.15-747T168-768h385q-2 17-1 35.5t6 36.5H168l312 179 140-81q14 13 37 24t41 16L480-432 168-611v347h624v-294.46q20-4.54 37.5-14.04T864-594v329.77Q864-234 842.5-213 821-192 792-192H168Zm0-504v432-432Zm576 72q-50 0-85-35t-35-85q0-50 35-85t85-35q50 0 85 35t35 85q0 50-35 85t-85 35Z",
);
export const MarkEmailReadIcon = icon(
	"M22 8l-10-6L2 8v12h20V8zm-10-3.7L19.2 8.6 12 13 4.8 8.6 12 4.3zM4 18v-7.6l8 4.9 8-4.9V18H4z",
	"0 0 24 24",
);
export const MuteIcon = icon(
	"M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z",
	"0 0 24 24",
);
export const FilterIcon = icon("M10 18h4v-2h-4v2zM3 6v2h18V6H3zm3 7h12v-2H6v2z", "0 0 24 24");
export const PriorityHighIcon = icon(
	"M480-120q-33 0-56.5-23.5T400-200q0-33 23.5-56.5T480-280q33 0 56.5 23.5T560-200q0 33-23.5 56.5T480-120Zm-80-240v-480h160v480H400Z",
);
