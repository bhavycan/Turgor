// Registers every GSAP plugin once. Import gsap things from here, never from 'gsap/*' directly.
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import { DrawSVGPlugin } from 'gsap/DrawSVGPlugin';
import { Flip } from 'gsap/Flip';
import { CustomEase } from 'gsap/CustomEase';
import { useGSAP } from '@gsap/react';
import './motion-tokens'; // creates the 'sap' and 'turgor' eases

gsap.registerPlugin(useGSAP, ScrollTrigger, SplitText, DrawSVGPlugin, Flip, CustomEase);

export { gsap, ScrollTrigger, SplitText, DrawSVGPlugin, Flip, CustomEase, useGSAP };
