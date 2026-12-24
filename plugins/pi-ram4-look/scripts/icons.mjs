// Writes icons.module.css: Pi's icons drawn again with RAM4's recipe, a thick shape as the logo's letters and a detail
// by hand as its stroke. Pi draws its icons as an `<svg>` of one path, without a name: each is known by that path, read
// here from the installed icons. Run after changing a drawing or updating Pi: node scripts/icons.mjs
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

/** The drawings on a 24 × 24 grid: `[shape, detail]`, each a path of strokes, and how thick a detail alone is. */
const BOX = "M4 5H20V19H4Z";
const ROUND = "M12 3.6A8.4 8.4 0 1 1 11.9 3.6Z";
const CLOUD = "M7 18.5A4 4 0 0 1 6.6 10.6A5.6 5.6 0 0 1 17.4 10.4A4.1 4.1 0 0 1 17.2 18.5Z";
const FOLDER = "M3.5 5.5H9.5L12 8.2H20.5V18.8H3.5Z";
const PAGE = "M5.5 3.5H14L18.5 8V20.5H5.5Z";
const BUBBLE = "M3.6 4.6H20.4V16.4H11L6.8 20.4V16.4H3.6Z";
const TRAY = "M4 14V19.4H20V14";
const PERSON = "M12 4A3.7 3.7 0 1 1 11.9 4ZM4.6 20.2C5 15.8 8 14 12 14C16 14 19 15.8 19.4 20.2";
const SIDE_PERSON = "M9.5 4.4A3.5 3.5 0 1 1 9.4 4.4ZM3 20C3.3 16 5.8 14.2 9.5 14.2C13.2 14.2 15.7 16 16 20";
const LEFT = "M14.6 5.2C12.8 7.6 10.8 9.9 8.4 11.9C10.6 13.9 12.8 16.2 15 18.8";
const RIGHT = "M9.2 5.2C11.2 7.6 13.2 9.9 15.6 11.9C13.4 14 11.2 16.3 9 18.8";
const DOWN = "M5.2 9.2C7.6 11.2 9.9 13.2 11.9 15.6C14 13.4 16.3 11.2 18.8 9";
const UP = "M5.2 14.8C7.6 12.8 9.9 10.8 11.9 8.4C14 10.6 16.3 12.8 18.8 15";
const CHECK = "M4.4 12.6C6.4 14.2 8.2 16.4 9.6 19C12 13.4 15.4 8.4 20 4.8";
const CROSS = "M5.4 5.6C9.6 9.4 14.2 14 18.6 18.6M18.4 5.2C14.4 9.4 9.8 14.2 5.6 18.8";
const GEAR =
	"M12 6.6A5.4 5.4 0 1 1 11.9 6.6ZM12 2.8V6M12 18V21.2M2.8 12H6M18 12H21.2M5.5 5.5L7.7 7.7M16.3 16.3L18.5 18.5M18.5 5.5L16.3 7.7M7.7 16.3L5.5 18.5";
const LOOP = "M19.4 8.6A8.2 8.2 0 1 0 20.2 12.6";
const EYE = "M2.6 12C5 7.6 8.2 5.6 12 5.6C15.8 5.6 19 7.6 21.4 12C19 16.4 15.8 18.4 12 18.4C8.2 18.4 5 16.4 2.6 12Z";
const PIN = "M8 3.8H16M9.2 4V10.4L6 14.4H18L14.8 10.4V4";
const DRAWINGS = {
	add: ["M4.4 12H19.6", "M12.3 4C11.8 9 12 15 11.7 20"],
	apps: [
		"M4 4H9.5V9.5H4ZM14.5 4H20V9.5H14.5ZM4 14.5H9.5V20H4Z",
		"M17.4 14.4C15 14.4 14.2 16 14.4 17.6C14.6 19.4 16 20.2 17.6 20C19.4 19.7 20.2 18.4 20 16.8C19.8 15.2 18.6 14.2 16.8 14.6",
	],
	archive: ["M3.6 4.4H20.4V9H3.6ZM5 9V19.6H19V9", "M9.4 13.2C11 12.8 13 12.8 14.8 13.1"],
	"arrow-back": ["", "M20.4 12.4C15 11.7 9.4 11.8 4 12M10.4 5.4C8.6 8 6.5 10.2 3.9 12C6.5 13.8 8.7 16 10.6 18.7"],
	"arrow-downward": [
		"",
		"M12.3 3.6C11.8 9 11.9 14.6 12 20M5.4 13.6C8 15.4 10.2 17.5 12 20.1C13.8 17.5 16 15.3 18.7 13.4",
	],
	"arrow-upward": ["", "M11.7 20.4C12.2 15 12.1 9.4 12 4M5.4 10.4C8 8.6 10.2 6.5 12 3.9C13.8 6.5 16 8.7 18.7 10.6"],
	"auto-awesome": [
		"M10.4 3.6L12.6 9.2L18.2 11.4L12.6 13.6L10.4 19.2L8.2 13.6L2.8 11.4L8.2 9.2Z",
		"M18.8 15.4C18.6 17.2 18.7 19 18.6 20.8M16 18.2C17.8 18 19.6 18.1 21.4 17.9",
	],
	bolt: ["", "M14.6 2.8L6.2 13.4L17.8 10.6L9 21.4"],
	build: ["M4.6 19.6L12.4 11.6", "M19.8 7.4C19.2 11 15.6 12.8 12.6 11.4C10 9.8 10.4 5.4 14.6 4.2L14.8 8.2L19.8 7.4"],
	"broken-image": [BOX, "M4.6 15.6L9.4 10.6L12 14L14.6 11.2L19.4 15.4"],
	"calendar-month": [
		"M4 5.6H20V20H4ZM8 3V6M16 3V6",
		"M7.6 11.2C10.6 10.8 13.6 10.8 16.6 11M7.8 15.2C9.6 14.9 11.2 14.9 12.8 15",
	],
	"call-split": [
		"M12 20.4V13L5.6 6.4",
		"M14.4 10.4C16 8.8 17.4 7.2 18.8 5.2M13.6 4.6C15.4 4.8 17.2 4.8 19.2 4.6C19 6.6 19 8.4 19.2 10.2",
	],
	"chat-bubble": [BUBBLE, "M7.8 9.2C10.4 8.7 13.4 8.7 16.2 9M7.9 12.6C9.6 12.3 11.2 12.3 12.8 12.4"],
	check: ["", CHECK],
	"chevron-left": ["", LEFT],
	"chevron-right": ["", RIGHT],
	close: ["", CROSS],
	"close-small": ["", "M7.4 7.6C10.4 10.2 13.4 13.2 16.6 16.4M16.4 7.4C13.6 10.2 10.6 13.2 7.6 16.6"],
	cloud: [CLOUD, "M9 14.6C11 14.2 13 14.2 15 14.5"],
	"cloud-off": [CLOUD, "M3.4 3.8C9 9 15 15 20.4 20.6"],
	"cloud-sync": [CLOUD, "M9.4 13.4C9.8 11.8 12.6 11.2 14 12.8M14.6 14C14 15.8 11.4 16.2 9.8 14.8"],
	code: ["M7.4 6.4L2.8 12L7.4 17.6M16.6 6.4L21.2 12L16.6 17.6", "M14 3.8C12.8 9.2 11.4 14.8 9.8 20.2"],
	compress: ["M4 12H20", "M8.6 3.6L12 7.8L15.4 3.4M8.6 20.4L12 16.2L15.4 20.6"],
	computer: ["M4.4 4.4H19.6V15H4.4Z", "M2.4 19.6C8.6 19.1 15.2 19.1 21.6 19.4"],
	"content-copy": ["M8.6 8.6H20V20H8.6Z", "M15 4.2C11.4 3.8 7.6 3.9 4.2 4.2C3.8 7.6 3.9 11.4 4.2 15"],
	"data-object": [
		"",
		"M9 3.8C5.4 4 6.6 7 6.4 9.2C6.2 11 5 11.8 3.4 12C5 12.2 6.2 13.2 6.4 15C6.6 17.2 5.4 20 9 20.2M15 3.8C18.6 4 17.4 7 17.6 9.2C17.8 11 19 11.8 20.6 12C19 12.2 17.8 13.2 17.6 15C17.4 17.2 18.6 20 15 20.2",
	],
	delete: [
		"M6 7.4L7 20.4H17L18 7.4",
		"M3.6 6.6C9 5.9 15 5.9 20.4 6.4M9.4 5.6C9.6 4 10.4 3.4 12 3.4C13.6 3.4 14.4 4 14.6 5.6",
	],
	description: [PAGE, "M8.8 12.2C10.8 11.8 13 11.8 15.2 12M8.9 16C10.4 15.7 11.8 15.7 13.2 15.8"],
	"dock-to-left": [BOX, "M15.2 5.4C14.8 9.8 15 14.4 14.8 18.6"],
	"dock-to-right": [BOX, "M9.2 5.4C8.8 9.8 9 14.4 8.8 18.6"],
	download: [TRAY, "M12.2 3.6C11.8 7.4 11.9 11 12 14.6M7.4 10.4C9.2 11.6 10.7 13 12 14.8C13.3 13 14.8 11.5 16.6 10.2"],
	draft: [PAGE, "M9 16.4L13.8 11L15.4 12.6L10.6 17.2"],
	draw: ["M4 20L5 15.4L15.6 4.6L19.4 8.4L8.6 19Z", "M13 20.6C15 18.4 16 21.4 18 19.6C19 18.8 20 19 21 19.6"],
	edit: ["M4 20L5 15.4L15.6 4.6L19.4 8.4L8.6 19Z", "M12.8 7.8L16.2 11.2"],
	"edit-square": [
		"M12.4 4.6H4.4V19.6H19.4V12",
		"M9 15.2C9.4 13.6 9.8 12.4 10.6 11.4L18.4 3.4L20.8 5.8L12.8 13.6C11.8 14.4 10.6 14.8 9 15.2",
	],
	error: [ROUND, "M12.2 7.4C11.9 9.4 11.9 11 12 13M12 16.5V16.7"],
	"expand-less": ["", UP],
	"expand-more": ["", DOWN],
	"filter-list": ["M3.6 6.4H20.4", "M6.6 12.2C10 11.8 14 11.8 17.4 12M10 17.8C11.4 17.6 12.8 17.6 14.2 17.7"],
	"fit-screen": [
		"M3.8 8.6V4.4H8.4M15.6 4.4H20.2V8.6M20.2 15.4V19.6H15.6M8.4 19.6H3.8V15.4",
		"M9 12.2C11 11.8 13 11.8 15 12",
	],
	folder: [FOLDER, "M7.4 15.4C10 13.4 13.2 12.6 16.6 12.4"],
	"folder-open": [
		"M3.5 18.8V5.5H9.5L12 8.2H19V11",
		"M3.8 18.8C4.8 16.2 5.8 13.8 7 11.6C11.8 11.2 16.8 11.2 21.4 11.4C20.4 14 19.4 16.4 18.2 18.8C13.4 19.1 8.6 19.1 3.8 18.8",
	],
	forum: [
		"M3.4 3.8H16.6V12.8H8.4L5.4 15.6V12.8H3.4Z",
		"M19.6 8.4C20.4 11 20.4 14 20.2 16.8L20 20.2L17 17.4C14.2 17.6 11.6 17.6 9 17.2",
	],
	group: [SIDE_PERSON, "M16 4.8C18.8 5 19.6 7 19 8.8C18.6 10 17.6 10.8 16.2 11M18 14.6C20.2 15.4 21.2 17.4 21.4 19.8"],
	history: ["M5.2 6.8A8.4 8.4 0 1 1 3.8 13.4", "M4.4 3.4L4.6 7.4L8.6 7.2M12.2 7.6C11.9 9.4 12 11 12 12.4L15.8 14.8"],
	home: ["M5.4 10.4V20H18.6V10.4", "M2.8 12C6 9 9 6 12 3.2C15 6.2 18 9 21.4 11.8"],
	"how-to-vote": ["M4 13.4V20H20V13.4", "M7.6 9.6C9 10.8 10.2 12.2 11 13.6C12.6 10 14.6 6.6 17.4 3.8"],
	image: [BOX, "M4.8 17.4L9.6 11.2L13 15.4L15.4 12.8L19.4 17"],
	inbox: [
		"M4 4.4H20V19.6H4Z",
		"M4.6 13.4C6 13.2 7.4 13.2 8.6 13.4C9.4 16.4 14.6 16.4 15.4 13.4C16.8 13.2 18 13.2 19.4 13.3",
	],
	info: [ROUND, "M12 11C12.2 12.8 12.1 14.6 12 16.6M12 7.5V7.7"],
	"ink-eraser": ["M9 19.4L3.6 14L14 3.8L20.4 10.2L11.2 19.4Z", "M11 20.6C14.2 20.1 17.4 20.1 20.8 20.3"],
	keep: [PIN, "M12.1 14.8C11.9 17 12 19 11.9 21.2"],
	"keep-off": [PIN, "M3.4 3.6C9 9 15 15 20.6 20.6"],
	key: ["M8 7.4A4.6 4.6 0 1 1 7.9 7.4Z", "M12.6 12.2C15.4 11.8 18.4 11.8 21.4 12M18 12C18.2 13.4 18.1 14.6 18 16"],
	keyboard: ["M2.8 6H21.2V18H2.8Z", "M8 14.8C10.6 14.4 13.4 14.4 16 14.6M7 10.3V10.5M12 10.3V10.5M17 10.3V10.5"],
	"keyboard-arrow-down": ["", DOWN],
	"keyboard-arrow-left": ["", LEFT],
	"keyboard-arrow-right": ["", RIGHT],
	"keyboard-arrow-up": ["", UP],
	"keyboard-command-key": [
		"M9 9H15V15H9Z",
		"M9 9C9.2 6 8 4.2 6.2 4.4C4 4.8 3.8 8.8 9 9M15 9C14.8 6 16 4.2 17.8 4.4C20 4.8 20.2 8.8 15 9M9 15C9.2 18 8 19.8 6.2 19.6C4 19.2 3.8 15.2 9 15M15 15C14.8 18 16 19.8 17.8 19.6C20 19.2 20.2 15.2 15 15",
	],
	lan: [
		"M9 3.4H15V8.4H9ZM3 15.6H9V20.6H3ZM15 15.6H21V20.6H15Z",
		"M12 8.8C12.1 10 12 11 12 12C9.8 11.9 8 11.9 6 12.1L6 15M12 12C14.2 11.9 16 12 18 12.1L18 15",
	],
	layers: ["M12 3.4L21 9.4L12 15.4L3 9.4Z", "M3.4 14.6C6.4 16.6 9.2 18.6 12 20.8C14.8 18.6 17.6 16.6 20.6 14.4"],
	link: [
		"M10 7.4H7.4A4.6 4.6 0 0 0 7.4 16.6H10M14 7.4H16.6A4.6 4.6 0 0 1 16.6 16.6H14",
		"M8.4 12.2C10.8 11.8 13.2 11.8 15.6 12",
	],
	lock: ["M4.8 10.6H19.2V20.4H4.8Z", "M8 10C7.6 6 9 3.4 12 3.4C15 3.4 16.4 6 16 10M12.1 14.2C11.9 15.2 12 16 12 17"],
	logout: [
		"M12 4.4H4.4V19.6H12",
		"M9.6 12.3C13 11.8 17 11.8 20.6 12M16 7.4C17.4 9.2 19 10.8 20.8 12C19 13.3 17.4 14.8 16.2 16.8",
	],
	memory: [
		"M6.4 6.4H17.6V17.6H6.4ZM9.4 3V6M14.6 3V6M9.4 18V21M14.6 18V21M3 9.4H6M3 14.6H6M18 9.4H21M18 14.6H21",
		"M9.8 14.2L14.2 9.8M11 9.6L14.4 9.6L14.4 13",
	],
	menu: ["M3.6 6.4H20.4M3.6 17.6H20.4", "M3.6 12.3C9 11.7 15 11.7 20.4 12"],
	"menu-book": [
		"M12 6.6C9 4.6 6 4.4 3.2 5V18.8C6 18.2 9 18.4 12 20.4C15 18.4 18 18.2 20.8 18.8V5C18 4.4 15 4.6 12 6.6Z",
		"M12.1 7C11.9 11.4 12 15.6 12 19.8",
	],
	monitoring: ["M4.6 20V14M9.6 20V11M14.6 20V14M19.6 20V9.6", "M3.6 9.6L9.4 5.4L14 8.8L20.6 3.4"],
	"more-horiz": ["", "M5 12V12.2M12 11.8V12M19 12V12.2", 3.6],
	"move-up": [
		"M4 4.4V19.6",
		"M9 14.4C12 14.6 15.4 14.6 16.4 11.4C16.8 9.6 16.7 7.4 16.6 5M12.4 8.8C14 7.6 15.4 6.2 16.6 4.4C17.8 6.2 19.2 7.6 21 8.6",
	],
	neurology: [
		"M12 4C8.4 2.4 5 5 5.6 8.2C2.8 9.6 2.8 14 5.6 15.4C5 18.8 8.6 21.4 12 19.8C15.4 21.4 19 18.8 18.4 15.4C21.2 14 21.2 9.6 18.4 8.2C19 5 15.6 2.4 12 4Z",
		"M12.2 7.4L9.6 11.8L14.4 12.2L11.8 16.6",
	],
	"open-in-full": [
		"M4 13.4V20H10.6",
		"M13.4 10.6C15.6 8.6 17.8 6.4 20.2 3.9M13.6 3.7C15.8 3.9 18 3.9 20.3 3.7C20.1 6 20.1 8.2 20.3 10.4M10.4 13.8L5 19.2",
	],
	"open-in-new": [
		"M10 4.6H4.4V19.6H19.4V14",
		"M10.8 13.4C13.8 10.6 16.8 7.6 20.2 4M14.6 3.6C16.6 3.8 18.4 3.8 20.4 3.6C20.2 5.6 20.2 7.6 20.4 9.4",
	],
	person: [PERSON, ""],
	"person-add": [SIDE_PERSON, "M19.2 7.4C19 9.6 19.1 11.6 19 13.8M16 10.8C18 10.5 20 10.5 22 10.6"],
	"person-remove": [SIDE_PERSON, "M16 10.8C18 10.5 20 10.5 22 10.6"],
	"plug-connect": [
		"M7.6 8.4H16.4V12.4C16.4 17.6 7.6 17.6 7.6 12.4Z",
		"M9.8 3.4L9.7 7.6M14.3 3.4L14.2 7.6M12.1 17C11.9 18.4 12 19.6 11.9 21",
	],
	policy: [
		"M12 3L19.8 6V11.6C19.8 16 16.6 19.4 12 21C7.4 19.4 4.2 16 4.2 11.6V6Z",
		"M8.4 11.8C9.6 12.8 10.6 14 11.2 15.2C12.4 12.4 14 10 16 8.2",
	],
	public: [ROUND, "M4 12.3C9.2 11.7 14.8 11.7 20 12M12 4C8.2 8.6 8.2 15.4 12 20C15.8 15.4 15.8 8.6 12 4"],
	"published-with-changes": [LOOP, "M8 12.2C9.2 13.2 10.2 14.4 10.8 15.6C12.4 12 15.6 8 20.2 4.8"],
	redo: ["", "M4.6 18.6C4.4 12 9 8.6 19.4 9.2M14.4 4C16 6 17.6 7.8 19.8 9.2C17.6 10.6 16 12.4 14.6 14.6"],
	undo: ["", "M19.4 18.6C19.6 12 15 8.6 4.6 9.2M9.6 4C8 6 6.4 7.8 4.2 9.2C6.4 10.6 8 12.4 9.4 14.6"],
	refresh: [LOOP, "M20.2 3.8C20 5.6 20 7.2 20.2 9.2C18.2 9 16.6 9 14.8 9.2"],
	"restart-alt": [LOOP, "M20.2 3.8C20 5.6 20 7.2 20.2 9.2C18.2 9 16.6 9 14.8 9.2M12 11.9V12.1"],
	reply: ["", "M20 19.4C19.6 13.6 14.4 11 4.4 11.4M10 5.4C8.4 7.6 6.6 9.6 4.2 11.4C6.6 13 8.4 14.8 10 17.2"],
	search: [
		"M10.2 3.8A6.4 6.4 0 1 1 10.1 3.8Z",
		"M15.2 15.2C17.2 16.8 19 18.6 20.8 20.8M7.2 10C7.4 8.4 8.6 7.2 10.4 7.2",
	],
	settings: [GEAR, "M12.4 10.2C10.6 10 9.8 11.4 10.2 12.6C10.8 14.2 13.4 14 13.8 12.4C14 11.2 13.2 10.2 12 10.3"],
	"settings-ethernet": [
		"M7.4 6.4L2.8 12L7.4 17.6M16.6 6.4L21.2 12L16.6 17.6",
		"M8.4 12V12.2M12 11.9V12.1M15.6 12V12.2",
	],
	shapes: [
		"M4 13H11V20H4ZM17 12.8A3.7 3.7 0 1 1 16.9 12.8Z",
		"M12 3.2C10.6 5.6 9.2 7.8 7.6 10C10.6 10.2 13.4 10.2 16.4 10C14.8 7.8 13.4 5.4 12 3.2",
	],
	"smart-toy": [
		"M4.4 8H19.6V20H4.4ZM12 3.4V7.4",
		"M8 12.8C8.6 11.4 9.8 11.4 10.4 12.8M13.6 12.8C14.2 11.4 15.4 11.4 16 12.8M8.8 16C10.8 17.2 13.2 17.2 15.2 15.8",
	],
	star: ["M12 3.2L14.7 9L21 9.7L16.4 14L17.6 20.4L12 17.2L6.4 20.4L7.6 14L3 9.7L9.3 9Z", ""],
	steps: ["M3.6 20H9V14.6H14.4V9.2H20.4", "M4.4 9.6C6.6 7.8 8.6 5.8 10.4 3.6M6.6 3.4L10.6 3.4L10.8 7.4"],
	stop: ["M6 6H18V18H6Z", ""],
	"stop-circle": [
		ROUND,
		"M9.2 9.3C11 9.1 13 9.1 14.8 9.2C15 11 15 13 14.8 14.8C13 15 11 15 9.2 14.8C9 13 9 11 9.2 9.3",
	],
	"subdirectory-arrow-right": ["M5 3.8V14.4H13", "M14.4 9C16 11.2 17.8 12.8 20.2 14.4C17.8 15.8 16 17.6 14.6 20"],
	"task-alt": ["M19.8 9.6A8.4 8.4 0 1 1 15.6 4.4", "M8 11.4C9.4 12.6 10.8 14 11.6 15.4C13.6 11 17 6.8 21.2 3.8"],
	terminal: ["M3.4 4.4H20.6V19.6H3.4Z", "M7.4 8.6L11 11.8L7.6 15.4M12.8 15.6C14.2 15.3 15.4 15.3 16.8 15.4"],
	title: ["M5 5.4H19", "M12.3 6C11.8 10.6 12 15 11.8 19.6"],
	unarchive: [
		"M3.6 4.4H20.4V9H3.6ZM5 9V19.6H19V9",
		"M12.1 17.4C11.9 15.6 12 14 12 12.4M9.2 14.4C10.2 13.7 11.2 13 12 12C12.9 13 13.8 13.8 14.9 14.4",
	],
	"upload-file": [
		PAGE,
		"M12.1 17.6C11.9 15.6 12 13.6 12 11.8M9 14C10.2 13.2 11.2 12.4 12 11.4C12.9 12.4 13.9 13.3 15.1 14",
	],
	"view-agenda": [
		"M4 4.4H20V10.4H4Z",
		"M4.2 14C9.4 13.7 14.6 13.7 19.8 13.9C20 15.8 20 17.8 19.8 19.6C14.6 19.9 9.4 19.9 4.2 19.7C4 17.8 4 15.8 4.2 14",
	],
	"view-column-2": [
		"M4 4.4H10.4V19.6H4Z",
		"M14 4.6C16 4.4 18 4.4 19.9 4.5C20.1 9.4 20.1 14.4 19.9 19.4C18 19.6 16 19.6 14 19.5C13.8 14.6 13.8 9.6 14 4.6",
	],
	visibility: [EYE, "M12.4 9.6C10.4 9.4 9.4 10.8 9.7 12.4C10.2 14.6 13.6 14.6 14.2 12.4C14.5 10.8 13.4 9.6 11.8 9.8"],
	"visibility-off": [EYE, "M3.8 3.8C9.2 9 14.8 14.8 20.2 20.4"],
	warning: ["M12 3.8L21.4 20H2.6Z", "M12.2 9.6C11.9 11.2 12 12.6 12 14M12 17V17.2"],
	"zoom-in": [
		"M10.2 3.8A6.4 6.4 0 1 1 10.1 3.8Z",
		"M15.2 15.2C17.2 16.8 19 18.6 20.8 20.8M7.6 10.3C9.4 10 11 10 12.8 10.2M10.3 7.6C10 9.4 10.1 11 10.1 12.8",
	],
	"zoom-out": [
		"M10.2 3.8A6.4 6.4 0 1 1 10.1 3.8Z",
		"M15.2 15.2C17.2 16.8 19 18.6 20.8 20.8M7.6 10.3C9.4 10 11 10 12.8 10.2",
	],
	mail: ["M3 5H21V19H3Z", "M3.6 6.4C6.4 9 9.2 11.4 12 13.6C14.8 11.4 17.6 9 20.4 6.2"],
	"drive-file-move": [
		FOLDER,
		"M7.6 14C10 13.5 12.6 13.5 15.4 13.7M12.4 10.6C13.4 11.8 14.6 12.8 16 13.7C14.6 14.7 13.5 15.7 12.6 17",
	],
	label: ["M3.6 6H15.4L20.6 12L15.4 18H3.6Z", "M7.2 12.2C8.8 11.8 10.6 11.8 12.4 12"],
	"mark-email-unread": [
		"M13.4 5H3V19H21V11",
		"M3.6 6.4C6.4 9 9.2 11.4 12 13.6C13.8 12.2 15.6 10.7 17.2 9.2M19.8 3.4C18.2 3.2 17.4 4.4 17.7 5.6C18.1 7.2 20.6 7.2 21.1 5.6C21.4 4.4 20.6 3.3 19.4 3.5",
	],
	report: [ROUND, "M12.1 7.2C11.9 9.2 12 11 11.9 13M12 16.4V16.5", 2.4],
	send: ["M4 4.4L20.6 12L4 19.6L6.6 12Z", "M7.4 12.2C9.4 11.8 11.4 11.9 13.4 12"],
	schedule: [ROUND, "M12.1 7C11.9 8.8 12 10.6 12 12.2L15.6 14.6"],
	"attach-file": [
		"",
		"M17.6 7.4L17.4 16.4C17 22 7 22 6.6 16.4L6.7 7C7 2.6 13.8 2.6 14.2 7L14.1 15.8C13.8 18 10.4 18 10.2 15.8L10.3 8",
	],
	"attach-file-add": [
		"",
		"M17.6 9.4L17.4 16.4C17 22 7 22 6.6 16.4L6.7 7C7 2.6 13.8 2.6 14.2 7L14.1 15.8C13.8 18 10.4 18 10.2 15.8L10.3 8M20 2.6V6.6M18 4.6H22",
	],
};

/** Icons drawn in Pi's and the plugins' own code, not from the library: how each is known, and its drawing. */
const OWN = [
	// The things switch of the rail: one layer, two, three (coding/rail-things-icons.tsx).
	['svg:has(> path[d^="M480 -216L144 -480"])', ["M12 5.4L21 12L12 18.6L3 12Z", ""]],
	['svg:has(> path[d^="M480 -312L144 -576"])', DRAWINGS.layers],
	[
		'svg:has(> path[d^="M480 -394L180 -630"])',
		[
			"M12 2.8L20 8L12 13.2L4 8Z",
			"M4.4 12.4C7 14 9.6 15.6 12 17.4C14.4 15.6 17 14 19.6 12.2M4.4 16.4C7 18 9.6 19.6 12 21.4C14.4 19.6 17 18 19.6 16.2",
		],
	],
	// The Share chip's person with a plus (coding/share-glyph.tsx).
	[
		'svg[viewBox="63 -876 834 897"]',
		[
			"M12 3.4A3.6 3.6 0 1 1 11.9 3.4ZM3.6 19.4C4 14.8 7.4 12.8 12 12.8C16.6 12.8 20 14.8 20.4 19.4",
			"M12.1 16.4C11.9 18.4 12 20 11.9 22M9.2 19.3C11 19 13 19 14.8 19.1",
		],
	],
	// The captain without an icon of its own: a ship's wheel (pi-captains/icon.tsx).
	[
		'svg[data-captain-icon]:has(> circle[r="6.5"])',
		[
			"M12 5.4A6.6 6.6 0 1 1 11.9 5.4Z",
			"M12.2 2.2C11.8 8.6 12.1 15.4 11.9 21.8M3.6 7.2C9 10.2 15 13.8 20.4 16.9M20.3 7C15 10.3 9 13.7 3.7 17",
		],
	],
];

const FOLDERS = new URL("../node_modules/@earendil-works/elanor-icons-react/dist/", import.meta.url);
const pathOf = (name) => /", "([^"]+)"\)/.exec(readFileSync(new URL(`${name}.js`, FOLDERS), "utf8"))?.[1];
const all = readdirSync(FOLDERS)
	.filter((file) => file.endsWith(".js") && file !== "index.js" && file !== "create-icon.js")
	.map((file) => [file.slice(0, -3), pathOf(file.slice(0, -3))]);
/** The shortest start of an icon's path no icon of another drawing shares. */
const startOf = (path) => {
	for (let length = 12; length < path.length; length++) {
		const start = path.slice(0, length);
		if (!all.some(([, other]) => other !== path && other?.startsWith(start))) return start;
	}
	return path;
};
const stroke = (d, width, opacity) =>
	d === "" ? "" : `<path d="${d}" stroke-width="${width}"${opacity === 1 ? "" : ` opacity="${opacity}"`}/>`;
/** One detail alone carries the icon: as thick as reads at 16 px. */
const drawing = ([shape, detail, width = 2.4]) =>
	`${stroke(shape, 2.7, detail === "" ? 1 : 0.62)}${stroke(detail, shape === "" ? width : 2, 1)}`;
const write = (name, text) => writeFileSync(new URL(`../${name}`, import.meta.url), text);

const names = Object.keys(DRAWINGS);
const icons = [
	...names.map((name) => {
		const path = pathOf(name);
		if (path === undefined) throw new Error(`no icon ${name} in Pi`);
		return { selector: `svg:has(> path[d^="${startOf(path)}"])`, drawn: DRAWINGS[name] };
	}),
	...OWN.map(([selector, drawn]) => ({ selector, drawn })),
];
// One sheet, a row of drawings: one request, and Pi refuses a stylesheet with `data:` addresses.
write(
	"assets/icons.svg",
	`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${icons.length * 24} 24" preserveAspectRatio="none" fill="none" stroke="#000" stroke-linecap="round" stroke-linejoin="round">
${icons.map(({ drawn }, at) => `<g transform="translate(${at * 24})">${drawing(drawn)}</g>`).join("\n")}
</svg>
`,
);
const every = icons.map(({ selector }) => selector).join(", ");
write(
	"icons.module.css",
	`/*
 * Written by scripts/icons.mjs: Pi's icons with RAM4's recipe. The sheet is a mask, so each keeps its place's color.
 * Each one's place in it outweighs the rule they share, which has the weight of its heaviest selector.
 */
@media not (forced-colors: active) {
	:is(${every}) {
		background: currentColor;
		mask: url("./assets/icons.svg") 0 0 / ${icons.length * 100}% 100% no-repeat;
	}

	:is(${every}) > * {
		display: none;
	}

${icons.map(({ selector }, at) => `	:root:root ${selector} {\n		mask-position: ${+((at / (icons.length - 1)) * 100).toFixed(5)}% 0;\n	}`).join("\n\n")}
}
`,
);
console.log(`${icons.length} icons`);
