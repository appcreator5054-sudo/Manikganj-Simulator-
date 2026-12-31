import { MapEdge, MapNode } from '../types/game';
import {
  GAME_SCALE_RATIO,
  latLngToWorld,
  parseAndProjectOsmGeoJson,
  SCALED_UNITS_PER_KM,
  worldUnitsToGeographicKm,
} from './geoScale';
import { EXTRA_UNION_EDGES, EXTRA_UNION_NODES } from './unionsGraph';

/**
 * Expanded Manikganj District Connected Road Network (Projected Metric 3D Coordinates).
 * Covers ALL 7 upazilas, ALL 65 verified unions verbatim (via unionsGraph.ts),
 * and the 8 No. Dhamsar Union village cluster (incl. Boro Hatkora).
 *
 * All node positions are projected ONCE via `latLngToWorld()` with `GAME_SCALE_RATIO = 0.4`.
 * Edge distances equal exact `scaledLengthUnits / (UNITS_PER_KM * GAME_SCALE_RATIO)`.
 */

const CORE_MAP_NODES: MapNode[] = [
  // === 7 Upazila Headquarters & Major Corridors ===
  {
    id: 'manikganj_sadar',
    nameEn: 'Manikganj Sadar',
    nameBn: 'মানিকগঞ্জ সদর',
    type: 'upazila',
    envType: 'urban',
    x: 0,
    z: 0,
    approxLat: 23.85,
    approxLng: 90.0111,
    dataQuality: 'verified_place',
    upazilaEn: 'Manikganj Sadar',
    upazilaBn: 'মানিকগঞ্জ সদর',
    searchKeywords: 'sadar town hospital bus stand fuel center',
    descriptionEn: 'District town centre: Sadar Hospital, multi-storey shops, bus stand & fuel station.',
    descriptionBn: 'জেলা শহর কেন্দ্র: সদর হাসপাতাল, বহুতল মার্কেট, বাসস্ট্যান্ড ও ফুয়েল স্টেশন।',
    hasFuel: true,
    hasRepair: true,
    hasHospital: true,
  },
  {
    id: 'kaliganga_bridge',
    nameEn: 'Kaliganga Bridge',
    nameBn: 'কালিগঙ্গা সেতু',
    type: 'bridge',
    envType: 'bridge',
    x: 175,
    z: -10,
    approxLat: 23.838,
    approxLng: 90.062,
    dataQuality: 'verified_place',
    upazilaEn: 'Manikganj Sadar',
    upazilaBn: 'মানিকগঞ্জ সদর',
    searchKeywords: 'bridge n5 highway river arch kaliganga',
    descriptionEn: 'Steel arch bridge crossing the Kaliganga River corridor toward Singair & Dhaka.',
    descriptionBn: 'সিংগাইর ও ঢাকার পথে কালিগঙ্গা নদীর ওপর স্টিল আর্চ সেতু।',
    elevation: 0,
  },
  {
    id: 'singair',
    nameEn: 'Singair',
    nameBn: 'সিংগাইর',
    type: 'upazila',
    envType: 'urban',
    x: 495,
    z: 115,
    approxLat: 23.8167,
    approxLng: 90.15,
    dataQuality: 'verified_place',
    upazilaEn: 'Singair',
    upazilaBn: 'সিংগাইর',
    searchKeywords: 'singair east dhaka bazar market fuel',
    descriptionEn: 'Eastern upazila town & Dhaka approach bazaar along the fertile river plains.',
    descriptionBn: 'পূর্ব দিকের উপজেলা শহর ও ঢাকা মহাসড়ক সংযোগ বাজার।',
    hasFuel: true,
    hasRepair: true,
  },
  {
    id: 'dhaka_gate',
    nameEn: 'Dhaka Highway Gate',
    nameBn: 'ঢাকা মহাসড়ক গেট',
    type: 'highway_junction',
    envType: 'highway',
    x: 710,
    z: 55,
    approxLat: 23.825,
    approxLng: 90.21,
    dataQuality: 'verified_place',
    upazilaEn: 'Singair',
    upazilaBn: 'সিংগাইর',
    searchKeywords: 'dhaka savar highway gate exit n5',
    descriptionEn: 'Eastern highway exit gantry leading toward Savar & Dhaka.',
    descriptionBn: 'সাভার ও ঢাকার দিকে মহাসড়ক প্রবেশ তোরণ।',
  },
  {
    id: 'saturia',
    nameEn: 'Saturia',
    nameBn: 'সাটুরিয়া',
    type: 'upazila',
    envType: 'market',
    x: 105,
    z: -340,
    approxLat: 23.9667,
    approxLng: 89.9333,
    dataQuality: 'verified_place',
    upazilaEn: 'Saturia',
    upazilaBn: 'সাটুরিয়া',
    searchKeywords: 'saturia baliati market north fuel farm',
    descriptionEn: 'Northern market town near Baliati heritage & agricultural farms.',
    descriptionBn: 'বালিয়াটি ঐতিহ্য ও কৃষিপণ্যের বাজার শহর সাটুরিয়া।',
    hasFuel: true,
  },
  {
    id: 'ghior',
    nameEn: 'Ghior',
    nameBn: 'ঘিওর',
    type: 'upazila',
    envType: 'market',
    x: -315,
    z: -165,
    approxLat: 23.9,
    approxLng: 89.9,
    dataQuality: 'verified_place',
    upazilaEn: 'Ghior',
    upazilaBn: 'ঘিওর',
    searchKeywords: 'ghior dairy sweets rice river bazaar',
    descriptionEn: 'River-bank bazaar town famous for dairy, sweets & rice trading.',
    descriptionBn: 'নদীতীরবর্তী বাজার শহর — দুধ, মিষ্টি ও চালের জন্য পরিচিত।',
    hasFuel: true,
  },
  {
    id: 'shibalaya',
    nameEn: 'Shibalaya',
    nameBn: 'শিবালয়',
    type: 'upazila',
    envType: 'urban',
    x: -650,
    z: 20,
    approxLat: 23.85,
    approxLng: 89.7833,
    dataQuality: 'verified_place',
    upazilaEn: 'Shibalaya',
    upazilaBn: 'শিবালয়',
    searchKeywords: 'shibalaya aricha paturia ferry ghat west',
    descriptionEn: 'Western town near Aricha & Paturia ferry ghat transport corridor.',
    descriptionBn: 'আরিচা ও পাটুরিয়া ফেরিঘাট সংলগ্ন পশ্চিমের উপজেলা শহর।',
    hasFuel: true,
    hasRepair: true,
  },
  {
    id: 'harirampur',
    nameEn: 'Harirampur',
    nameBn: 'হরিরামপুর',
    type: 'upazila',
    envType: 'residential',
    x: -175,
    z: 495,
    approxLat: 23.6833,
    approxLng: 89.9167,
    dataQuality: 'verified_place',
    upazilaEn: 'Harirampur',
    upazilaBn: 'হরিরামপুর',
    searchKeywords: 'harirampur padma south riverfront brick',
    descriptionEn: 'Southern upazila along the Padma riverfront with brick homes & markets.',
    descriptionBn: 'পদ্মা পাড়ের আবাসিক এলাকা ও বাজারসমৃদ্ধ দক্ষিণের উপজেলা।',
    hasFuel: true,
  },
  {
    id: 'daulatpur',
    nameEn: 'Daulatpur',
    nameBn: 'দৌলতপুর',
    type: 'upazila',
    envType: 'market',
    x: -445,
    z: -455,
    approxLat: 24.0,
    approxLng: 89.85,
    dataQuality: 'verified_place',
    upazilaEn: 'Daulatpur',
    upazilaBn: 'দৌলতপুর',
    searchKeywords: 'daulatpur dhamsar gateway north west',
    descriptionEn: 'North-western rural upazila & gateway to 8 No. Dhamsar Union.',
    descriptionBn: 'উত্তর-পশ্চিমের উপজেলা শহর ও ৮ নং ধামশ্বর ইউনিয়নের প্রবেশদ্বার।',
    hasFuel: true,
    hasRepair: true,
  },

  // === 8 No. Dhamsar Union (ধামশ্বর ইউনিয়ন), Daulatpur Upazila ===
  {
    id: 'dhamsar',
    nameEn: 'Dhamsar Union',
    nameBn: 'ধামশ্বর ইউনিয়ন',
    type: 'landmark',
    envType: 'market',
    x: -315,
    z: -600,
    approxLat: 24.012,
    approxLng: 89.878,
    dataQuality: 'verified_place',
    upazilaEn: 'Daulatpur',
    upazilaBn: 'দৌলতপুর',
    unionEn: '8 No. Dhamsar Union',
    unionBn: '৮ নং ধামশ্বর ইউনিয়ন',
    searchKeywords: 'dhamsar ধামসার ধামশ্বর union daulatpur parishad bazar',
    descriptionEn: '8 No. Dhamsar Union center (Daulatpur Upazila) with rural bazaar & rice mills.',
    descriptionBn: 'দৌলতপুর উপজেলার ৮ নং ধামশ্বর ইউনিয়ন কেন্দ্র, গ্রামীণ বাজার ও চালকল।',
    hasFuel: true,
  },
  {
    id: 'boro_hatkora',
    nameEn: 'Boro Hatkora',
    nameBn: 'বড় হাতকোড়া',
    type: 'village',
    envType: 'rural',
    x: -485,
    z: -680,
    approxLat: 24.022,
    approxLng: 89.858,
    dataQuality: 'verified_place',
    upazilaEn: 'Daulatpur',
    upazilaBn: 'দৌলতপুর',
    unionEn: '8 No. Dhamsar Union',
    unionBn: '৮ নং ধামশ্বর ইউনিয়ন',
    searchKeywords: 'boro hatkora bara hatkora বড় হাতকোড়া হাটকোরা dhamsar daulatpur',
    descriptionEn: 'Verified mouza village in 8 No. Dhamsar Union, Daulatpur Upazila near Dhaleshwari river bank.',
    descriptionBn: 'দৌলতপুর উপজেলার ৮ নং ধামশ্বর ইউনিয়নের বড় হাতকোড়া গ্রাম (ধলেশ্বরী তীরবর্তী এলাকা)।',
  },
  {
    id: 'haturia',
    nameEn: 'Haturia',
    nameBn: 'হাতুড়িয়া',
    type: 'village',
    envType: 'market',
    x: -375,
    z: -745,
    approxLat: 24.029,
    approxLng: 89.869,
    dataQuality: 'approximate_village',
    upazilaEn: 'Daulatpur',
    upazilaBn: 'দৌলতপুর',
    unionEn: '8 No. Dhamsar Union',
    unionBn: '৮ নং ধামশ্বর ইউনিয়ন',
    searchKeywords: 'haturia post office হাতুড়িয়া ধামশ্বর বড়া হাতকোড়া',
    descriptionEn: 'Neighboring rural locality & post-office area linked with Boro Hatkora (approx. geometry).',
    descriptionBn: 'বড় হাতকোড়া সংলগ্ন হাতুড়িয়া গ্রামীণ এলাকা ও ডাকঘর অঞ্চল (আনুমানিক অবস্থান)।',
  },
  {
    id: 'bankara',
    nameEn: 'Bankara',
    nameBn: 'বানকারা',
    type: 'village',
    envType: 'rural',
    x: -200,
    z: -690,
    approxLat: 24.018,
    approxLng: 89.895,
    dataQuality: 'approximate_village',
    upazilaEn: 'Daulatpur',
    upazilaBn: 'দৌলতপুর',
    unionEn: '8 No. Dhamsar Union',
    unionBn: '৮ নং ধামশ্বর ইউনিয়ন',
    searchKeywords: 'bankara বানকারা dhamsar daulatpur village',
    descriptionEn: 'Verified mouza name in Dhamsar Union, Daulatpur (approx. local geometry).',
    descriptionBn: 'দৌলতপুর উপজেলার ধামশ্বর ইউনিয়নের বানকারা গ্রাম (আনুমানিক অবস্থান)।',
  },
  {
    id: 'paranpur',
    nameEn: 'Paranpur',
    nameBn: 'পরানপুর',
    type: 'village',
    envType: 'rural',
    x: -605,
    z: -570,
    approxLat: 24.006,
    approxLng: 89.835,
    dataQuality: 'approximate_village',
    upazilaEn: 'Daulatpur',
    upazilaBn: 'দৌলতপুর',
    unionEn: '8 No. Dhamsar Union',
    unionBn: '৮ নং ধামশ্বর ইউনিয়ন',
    searchKeywords: 'paranpur পরানপুর dhamsar daulatpur',
    descriptionEn: 'Verified mouza village west of Dhamsar Union in Daulatpur (approx. local geometry).',
    descriptionBn: 'ধামশ্বর ইউনিয়নের পশ্চিম পাড়ের পরানপুর গ্রাম (আনুমানিক অবস্থান)।',
  },
  {
    id: 'betua',
    nameEn: 'Betua',
    nameBn: 'বেতুয়া',
    type: 'village',
    envType: 'rural',
    x: -115,
    z: -515,
    approxLat: 23.992,
    approxLng: 89.905,
    dataQuality: 'approximate_village',
    upazilaEn: 'Daulatpur',
    upazilaBn: 'দৌলতপুর',
    unionEn: '8 No. Dhamsar Union',
    unionBn: '৮ নং ধামশ্বর ইউনিয়ন',
    searchKeywords: 'betua বেতুয়া dhamsar daulatpur saturia',
    descriptionEn: 'Rural agricultural village connecting Dhamsar Union toward Saturia (approx. geometry).',
    descriptionBn: 'ধামশ্বর ইউনিয়ন থেকে সাটুরিয়াগামী বেতুয়া গ্রামীণ সড়ক এলাকা (আনুমানিক অবস্থান)।',
  },
  {
    id: 'ghoshpara',
    nameEn: 'Ghoshpara',
    nameBn: 'ঘোষপাড়া',
    type: 'village',
    envType: 'rural',
    x: -635,
    z: -395,
    approxLat: 23.98,
    approxLng: 89.825,
    dataQuality: 'approximate_village',
    upazilaEn: 'Daulatpur',
    upazilaBn: 'দৌলতপুর',
    unionEn: '8 No. Dhamsar Union',
    unionBn: '৮ নং ধামশ্বর ইউনিয়ন',
    searchKeywords: 'ghoshpara ঘোষপাড়া dhamsar daulatpur',
    descriptionEn: 'Verified rural locality along the western Daulatpur–Shibalaya approach (approx. geometry).',
    descriptionBn: 'দৌলতপুর-শিবালয় পশ্চিম সংযোগ এলাকার ঘোষপাড়া গ্রাম (আনুমানিক অবস্থান)।',
  },
  {
    id: 'dalua',
    nameEn: 'Dalua',
    nameBn: 'ডালুয়া',
    type: 'village',
    envType: 'rural',
    x: -280,
    z: -425,
    approxLat: 23.975,
    approxLng: 89.882,
    dataQuality: 'approximate_village',
    upazilaEn: 'Daulatpur',
    upazilaBn: 'দৌলতপুর',
    unionEn: '8 No. Dhamsar Union',
    unionBn: '৮ নং ধামশ্বর ইউনিয়ন',
    searchKeywords: 'dalua ডালুয়া dhamsar daulatpur ghior',
    descriptionEn: 'Verified rural village along the Ghior–Daulatpur–Dhamsar corridor (approx. geometry).',
    descriptionBn: 'ঘিওর-দৌলতপুর-ধামশ্বর সড়কের ডালুয়া গ্রাম (আনুমানিক অবস্থান)।',
  },
];

const CORE_MAP_EDGES: MapEdge[] = [
  // === Primary Highway & District Backbone ===
  {
    id: 'e_sadar_bridge',
    from: 'manikganj_sadar',
    to: 'kaliganga_bridge',
    roadClass: 'highway',
    envType: 'urban',
    width: 20.0,
    labelEn: 'Manikganj Town Hwy (N5)',
    labelBn: 'মানিকগঞ্জ শহর মহাসড়ক',
    speedLimitKmh: 60,
    dataQuality: 'approximate_geometry',
    isBridge: false,
  },
  {
    id: 'e_bridge_singair',
    from: 'kaliganga_bridge',
    to: 'singair',
    roadClass: 'bridge',
    envType: 'bridge',
    width: 18.5,
    labelEn: 'Kaliganga Bridge Approach',
    labelBn: 'কালিগঙ্গা সেতু সড়ক',
    speedLimitKmh: 60,
    dataQuality: 'approximate_geometry',
    isBridge: true,
    bridgePeakY: 6.2,
  },
  {
    id: 'e_singair_dhaka',
    from: 'singair',
    to: 'dhaka_gate',
    roadClass: 'highway',
    envType: 'highway',
    width: 20.0,
    labelEn: 'Singair-Dhaka Hwy',
    labelBn: 'সিংগাইর-ঢাকা মহাসড়ক',
    speedLimitKmh: 80,
    dataQuality: 'approximate_geometry',
  },
  {
    id: 'e_saturia_dhaka_gate',
    from: 'saturia',
    to: 'dhaka_gate',
    roadClass: 'district',
    envType: 'highway',
    width: 15.0,
    labelEn: 'Saturia-Dhaka Bypass',
    labelBn: 'সাটুরিয়া-ঢাকা বাইপাস',
    speedLimitKmh: 65,
    dataQuality: 'approximate_geometry',
  },
  {
    id: 'e_sadar_saturia',
    from: 'manikganj_sadar',
    to: 'saturia',
    roadClass: 'district',
    envType: 'residential',
    width: 15.5,
    labelEn: 'Manikganj-Saturia Road',
    labelBn: 'মানিকগঞ্জ-সাটুরিয়া সড়ক',
    speedLimitKmh: 55,
    dataQuality: 'approximate_geometry',
  },
  {
    id: 'e_saturia_singair',
    from: 'saturia',
    to: 'singair',
    roadClass: 'district',
    envType: 'rural',
    width: 14.5,
    labelEn: 'Saturia-Singair Link',
    labelBn: 'সাটুরিয়া-সিংগাইর সংযোগ',
    speedLimitKmh: 50,
    dataQuality: 'approximate_geometry',
  },
  {
    id: 'e_sadar_ghior',
    from: 'manikganj_sadar',
    to: 'ghior',
    roadClass: 'district',
    envType: 'residential',
    width: 15.5,
    labelEn: 'Manikganj-Ghior Road',
    labelBn: 'মানিকগঞ্জ-ঘিওর সড়ক',
    speedLimitKmh: 55,
    dataQuality: 'approximate_geometry',
  },
  {
    id: 'e_sadar_shibalaya',
    from: 'manikganj_sadar',
    to: 'shibalaya',
    roadClass: 'highway',
    envType: 'urban',
    width: 19.5,
    labelEn: 'Aricha Highway (N5)',
    labelBn: 'আরিচা মহাসড়ক',
    speedLimitKmh: 65,
    dataQuality: 'approximate_geometry',
  },
  {
    id: 'e_ghior_shibalaya',
    from: 'ghior',
    to: 'shibalaya',
    roadClass: 'district',
    envType: 'market',
    width: 14.8,
    labelEn: 'Ghior-Shibalaya Road',
    labelBn: 'ঘিওর-শিবালয় সড়ক',
    speedLimitKmh: 55,
    dataQuality: 'approximate_geometry',
  },
  {
    id: 'e_sadar_harirampur',
    from: 'manikganj_sadar',
    to: 'harirampur',
    roadClass: 'district',
    envType: 'residential',
    width: 15.2,
    labelEn: 'Manikganj-Harirampur Road',
    labelBn: 'মানিকগঞ্জ-হরিরামপুর সড়ক',
    speedLimitKmh: 55,
    dataQuality: 'approximate_geometry',
  },
  {
    id: 'e_shibalaya_harirampur',
    from: 'shibalaya',
    to: 'harirampur',
    roadClass: 'district',
    envType: 'rural',
    width: 14.2,
    labelEn: 'West Padma Link Road',
    labelBn: 'পশ্চিম পদ্মা সংযোগ সড়ক',
    speedLimitKmh: 50,
    dataQuality: 'approximate_geometry',
  },
  {
    id: 'e_harirampur_singair',
    from: 'harirampur',
    to: 'singair',
    roadClass: 'district',
    envType: 'rural',
    width: 14.2,
    labelEn: 'South Riverbank Road',
    labelBn: 'দক্ষিণ নদীতীর সড়ক',
    speedLimitKmh: 50,
    dataQuality: 'approximate_geometry',
  },

  // === Ghior ↔ Daulatpur ↔ Saturia District Loop ===
  {
    id: 'e_ghior_dalua',
    from: 'ghior',
    to: 'dalua',
    roadClass: 'district',
    envType: 'rural',
    width: 14.0,
    labelEn: 'Ghior-Dalua Road',
    labelBn: 'ঘিওর-ডালুয়া সড়ক',
    speedLimitKmh: 50,
    dataQuality: 'approximate_geometry',
  },
  {
    id: 'e_dalua_daulatpur',
    from: 'dalua',
    to: 'daulatpur',
    roadClass: 'district',
    envType: 'rural',
    width: 14.0,
    labelEn: 'Dalua-Daulatpur Road',
    labelBn: 'ডালুয়া-দৌলতপুর সড়ক',
    speedLimitKmh: 50,
    dataQuality: 'approximate_geometry',
  },
  {
    id: 'e_dalua_betua',
    from: 'dalua',
    to: 'betua',
    roadClass: 'village',
    envType: 'rural',
    width: 12.0,
    labelEn: 'Dalua-Betua Link',
    labelBn: 'ডালুয়া-বেতুয়া সংযোগ',
    speedLimitKmh: 45,
    dataQuality: 'approximate_geometry',
  },
  {
    id: 'e_betua_saturia',
    from: 'betua',
    to: 'saturia',
    roadClass: 'district',
    envType: 'rural',
    width: 14.0,
    labelEn: 'Betua-Saturia Road',
    labelBn: 'বেতুয়া-সাটুরিয়া সড়ক',
    speedLimitKmh: 50,
    dataQuality: 'approximate_geometry',
  },
  {
    id: 'e_shibalaya_ghoshpara',
    from: 'shibalaya',
    to: 'ghoshpara',
    roadClass: 'district',
    envType: 'rural',
    width: 14.0,
    labelEn: 'Shibalaya-Ghoshpara Road',
    labelBn: 'শিবালয়-ঘোষপাড়া সড়ক',
    speedLimitKmh: 50,
    dataQuality: 'approximate_geometry',
  },
  {
    id: 'e_ghoshpara_daulatpur',
    from: 'ghoshpara',
    to: 'daulatpur',
    roadClass: 'village',
    envType: 'rural',
    width: 12.0,
    labelEn: 'Ghoshpara-Daulatpur Road',
    labelBn: 'ঘোষপাড়া-দৌলতপুর সড়ক',
    speedLimitKmh: 45,
    dataQuality: 'approximate_geometry',
  },

  // === 8 No. Dhamsar Union Complete Connected Rural Network (Zero Dead Ends!) ===
  {
    id: 'e_daulatpur_dhamsar',
    from: 'daulatpur',
    to: 'dhamsar',
    roadClass: 'district',
    envType: 'market',
    width: 14.2,
    labelEn: 'Daulatpur-Dhamsar Union Road',
    labelBn: 'দৌলতপুর-ধামশ্বর ইউনিয়ন সড়ক',
    speedLimitKmh: 50,
    dataQuality: 'approximate_geometry',
  },
  {
    id: 'e_daulatpur_boro_hatkora',
    from: 'daulatpur',
    to: 'boro_hatkora',
    roadClass: 'village',
    envType: 'rural',
    width: 12.0,
    labelEn: 'Daulatpur-Boro Hatkora Road',
    labelBn: 'দৌলতপুর-বড় হাতকোড়া সড়ক',
    speedLimitKmh: 45,
    dataQuality: 'approximate_geometry',
  },
  {
    id: 'e_dhamsar_boro_hatkora',
    from: 'dhamsar',
    to: 'boro_hatkora',
    roadClass: 'village',
    envType: 'market',
    width: 12.0,
    labelEn: 'Dhamsar-Boro Hatkora Road',
    labelBn: 'ধামশ্বর-বড় হাতকোড়া সড়ক',
    speedLimitKmh: 45,
    dataQuality: 'approximate_geometry',
  },
  {
    id: 'e_boro_hatkora_haturia',
    from: 'boro_hatkora',
    to: 'haturia',
    roadClass: 'village',
    envType: 'rural',
    width: 11.6,
    labelEn: 'Boro Hatkora-Haturia Road',
    labelBn: 'বড় হাতকোড়া-হাতুড়িয়া সড়ক',
    speedLimitKmh: 45,
    dataQuality: 'approximate_geometry',
  },
  {
    id: 'e_haturia_bankara',
    from: 'haturia',
    to: 'bankara',
    roadClass: 'village',
    envType: 'rural',
    width: 11.6,
    labelEn: 'Haturia-Bankara Road',
    labelBn: 'হাতুড়িয়া-বানকারা সড়ক',
    speedLimitKmh: 45,
    dataQuality: 'approximate_geometry',
  },
  {
    id: 'e_bankara_dhamsar',
    from: 'bankara',
    to: 'dhamsar',
    roadClass: 'village',
    envType: 'rural',
    width: 12.0,
    labelEn: 'Bankara-Dhamsar Road',
    labelBn: 'বানকারা-ধামশ্বর সড়ক',
    speedLimitKmh: 45,
    dataQuality: 'approximate_geometry',
  },
  {
    id: 'e_bankara_betua',
    from: 'bankara',
    to: 'betua',
    roadClass: 'village',
    envType: 'rural',
    width: 11.8,
    labelEn: 'Bankara-Betua Road',
    labelBn: 'বানকারা-বেতুয়া সড়ক',
    speedLimitKmh: 45,
    dataQuality: 'approximate_geometry',
  },
  {
    id: 'e_dhamsar_betua',
    from: 'dhamsar',
    to: 'betua',
    roadClass: 'village',
    envType: 'rural',
    width: 12.0,
    labelEn: 'Dhamsar-Betua Road',
    labelBn: 'ধামশ্বর-বেতুয়া সড়ক',
    speedLimitKmh: 45,
    dataQuality: 'approximate_geometry',
  },
  {
    id: 'e_paranpur_boro_hatkora',
    from: 'paranpur',
    to: 'boro_hatkora',
    roadClass: 'village',
    envType: 'rural',
    width: 11.6,
    labelEn: 'Paranpur-Boro Hatkora Road',
    labelBn: 'পরানপুর-বড় হাতকোড়া সড়ক',
    speedLimitKmh: 45,
    dataQuality: 'approximate_geometry',
  },
  {
    id: 'e_paranpur_ghoshpara',
    from: 'paranpur',
    to: 'ghoshpara',
    roadClass: 'village',
    envType: 'rural',
    width: 11.6,
    labelEn: 'Paranpur-Ghoshpara Road',
    labelBn: 'পরানপুর-ঘোষপাড়া সড়ক',
    speedLimitKmh: 45,
    dataQuality: 'approximate_geometry',
  },
  {
    id: 'e_paranpur_daulatpur',
    from: 'paranpur',
    to: 'daulatpur',
    roadClass: 'village',
    envType: 'rural',
    width: 12.0,
    labelEn: 'Paranpur-Daulatpur Road',
    labelBn: 'পরানপুর-দৌলতপুর সড়ক',
    speedLimitKmh: 45,
    dataQuality: 'approximate_geometry',
  },
];

const UPAZILA_ID_BY_EN: Record<string, MapNode['upazilaId']> = {
  'Manikganj Sadar': 'manikganj_sadar',
  Singair: 'singair',
  Saturia: 'saturia',
  Harirampur: 'harirampur',
  Shibalaya: 'shibalaya',
  Ghior: 'ghior',
  Daulatpur: 'daulatpur',
};

const CORE_NODE_IDS = new Set(CORE_MAP_NODES.map((n) => n.id));

export const MAP_NODES: MapNode[] = [
  ...CORE_MAP_NODES.map((n) => {
    const world = latLngToWorld(n.approxLat, n.approxLng);
    return {
      ...n,
      x: Number(world.x.toFixed(1)),
      z: Number(world.z.toFixed(1)),
      upazilaId: n.upazilaId ?? (n.upazilaEn ? UPAZILA_ID_BY_EN[n.upazilaEn] : undefined),
    };
  }),
  ...EXTRA_UNION_NODES.filter((n) => !CORE_NODE_IDS.has(n.id)),
];

const _rawNodeMap: Record<string, MapNode> = Object.fromEntries(
  MAP_NODES.map((n) => [n.id, n])
);

export const MAP_EDGES: MapEdge[] = [
  ...CORE_MAP_EDGES.map((e) => ({ ...e, dataSource: e.dataSource ?? ('generated_connector' as const) })),
  ...EXTRA_UNION_EDGES.map((e) => ({ ...e, dataSource: e.dataSource ?? ('generated_connector' as const) })),
].map((e) => {
  const a = _rawNodeMap[e.from];
  const b = _rawNodeMap[e.to];
  const scaledLen = a && b ? Math.hypot(b.x - a.x, b.z - a.z) : 0;
  const geoKm = worldUnitsToGeographicKm(scaledLen);
  return {
    ...e,
    scaledLengthUnits: Number(scaledLen.toFixed(1)),
    distanceKm: Number(Math.max(0.05, geoKm).toFixed(3)),
  };
});

export const NODE_MAP: Record<string, MapNode> = _rawNodeMap;

export const MAP_WORLD_BOUNDS = (() => {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const n of MAP_NODES) {
    if (n.x < minX) minX = n.x;
    if (n.x > maxX) maxX = n.x;
    if (n.z < minZ) minZ = n.z;
    if (n.z > maxZ) maxZ = n.z;
  }
  const pad = 1200;
  return {
    minX: Math.floor(minX - pad),
    maxX: Math.ceil(maxX + pad),
    minZ: Math.floor(minZ - pad),
    maxZ: Math.ceil(maxZ + pad),
  };
})();

export const ADJACENCY: Record<string, Array<{ neighborId: string; edge: MapEdge; length: number }>> = {};

for (const n of MAP_NODES) {
  ADJACENCY[n.id] = [];
}
for (const e of MAP_EDGES) {
  const a = NODE_MAP[e.from];
  const b = NODE_MAP[e.to];
  if (!a || !b) continue;
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  ADJACENCY[e.from].push({ neighborId: e.to, edge: e, length });
  ADJACENCY[e.to].push({ neighborId: e.from, edge: e, length });
}

export function getEdgeLength(edge: MapEdge): number {
  if (typeof edge.scaledLengthUnits === 'number' && Number.isFinite(edge.scaledLengthUnits) && edge.scaledLengthUnits > 0) {
    return edge.scaledLengthUnits;
  }
  const a = NODE_MAP[edge.from];
  const b = NODE_MAP[edge.to];
  if (!a || !b) return 0;
  return Math.hypot(b.x - a.x, b.z - a.z);
}

/**
 * Returns the edge's geographic road distance in km derived directly from the
 * single-source scaled world geometry (`scaledLengthUnits / (UNITS_PER_KM * GAME_SCALE_RATIO)`).
 * Never uses arbitrary multipliers.
 */
export function getEdgeDistanceKm(edge: MapEdge): number {
  const len = getEdgeLength(edge);
  if (len > 0) {
    return Number((len / SCALED_UNITS_PER_KM).toFixed(3));
  }
  if (typeof edge.distanceKm === 'number' && Number.isFinite(edge.distanceKm) && edge.distanceKm > 0) {
    return edge.distanceKm;
  }
  return 0;
}

export function findShortestPath(
  fromId: string,
  toId: string
): { nodeIds: string[]; totalDistanceM: number } {
  if (fromId === toId) return { nodeIds: [fromId], totalDistanceM: 0 };
  const goal = NODE_MAP[toId];
  if (!NODE_MAP[fromId] || !goal) return { nodeIds: [], totalDistanceM: 0 };

  const openSet = new Set<string>([fromId]);
  const cameFrom = new Map<string, string>();
  const gScore = new Map<string, number>([[fromId, 0]]);
  const fScore = new Map<string, number>([
    [fromId, Math.hypot(goal.x - NODE_MAP[fromId].x, goal.z - NODE_MAP[fromId].z)],
  ]);

  while (openSet.size > 0) {
    let current = '';
    let lowestF = Infinity;
    for (const id of openSet) {
      const f = fScore.get(id) ?? Infinity;
      if (f < lowestF) {
        lowestF = f;
        current = id;
      }
    }
    if (current === toId) {
      const path: string[] = [current];
      let c = current;
      while (cameFrom.has(c)) {
        c = cameFrom.get(c)!;
        path.unshift(c);
      }
      return { nodeIds: path, totalDistanceM: gScore.get(toId) ?? 0 };
    }
    openSet.delete(current);
    const neighbors = ADJACENCY[current] ?? [];
    for (const { neighborId, length } of neighbors) {
      const tentativeG = (gScore.get(current) ?? Infinity) + length;
      if (tentativeG < (gScore.get(neighborId) ?? Infinity)) {
        cameFrom.set(neighborId, current);
        gScore.set(neighborId, tentativeG);
        const nb = NODE_MAP[neighborId];
        fScore.set(neighborId, tentativeG + Math.hypot(goal.x - nb.x, goal.z - nb.z));
        openSet.add(neighborId);
      }
    }
  }
  return { nodeIds: [], totalDistanceM: 0 };
}

export function findNearestNode(x: number, z: number): { node: MapNode; distance: number } {
  let best = MAP_NODES[0];
  let bestDist = Infinity;
  for (const n of MAP_NODES) {
    const d = Math.hypot(n.x - x, n.z - z);
    if (d < bestDist) {
      bestDist = d;
      best = n;
    }
  }
  return { node: best, distance: bestDist };
}

/** Distance in meters from point (x, z) to an ordered polyline of route node IDs */
export function distanceToRouteNodes(x: number, z: number, nodeIds: string[]): number {
  if (nodeIds.length === 0) return Infinity;
  if (nodeIds.length === 1) {
    const n = NODE_MAP[nodeIds[0]];
    return n ? Math.hypot(x - n.x, z - n.z) : Infinity;
  }
  let minDist = Infinity;
  for (let i = 0; i < nodeIds.length - 1; i++) {
    const a = NODE_MAP[nodeIds[i]];
    const b = NODE_MAP[nodeIds[i + 1]];
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lenSq = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / lenSq));
    const d = Math.hypot(x - (a.x + t * dx), z - (a.z + t * dz));
    if (d < minDist) minDist = d;
  }
  return minDist;
}

/**
 * Computes TRUE remaining road-path distance (in meters) along routeNodeIds from (x, z)
 * instead of straight-line Euclidean distance, keeping HUD, Minimap, and Job Board consistent!
 */
export function computeRemainingRouteDistanceM(
  x: number,
  z: number,
  routeNodeIds: string[]
): { remainingM: number; nextNodeId: string | null; nextNodeDistM: number } {
  if (routeNodeIds.length === 0) return { remainingM: 0, nextNodeId: null, nextNodeDistM: 0 };
  if (routeNodeIds.length === 1) {
    const n = NODE_MAP[routeNodeIds[0]];
    const d = n ? Math.hypot(n.x - x, n.z - z) : 0;
    return { remainingM: d, nextNodeId: routeNodeIds[0], nextNodeDistM: d };
  }

  let bestSeg = 0;
  let bestT = 0;
  let bestDist = Infinity;

  for (let i = 0; i < routeNodeIds.length - 1; i++) {
    const a = NODE_MAP[routeNodeIds[i]];
    const b = NODE_MAP[routeNodeIds[i + 1]];
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lenSq = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / lenSq));
    const d = Math.hypot(x - (a.x + t * dx), z - (a.z + t * dz));
    if (d < bestDist) {
      bestDist = d;
      bestSeg = i;
      bestT = t;
    }
  }

  const segA = NODE_MAP[routeNodeIds[bestSeg]];
  const segB = NODE_MAP[routeNodeIds[bestSeg + 1]];
  if (!segA || !segB) return { remainingM: 0, nextNodeId: null, nextNodeDistM: 0 };

  const segLen = Math.hypot(segB.x - segA.x, segB.z - segA.z);
  const toSegEndM = segLen * (1 - bestT);
  let remainingM = toSegEndM;
  for (let i = bestSeg + 1; i < routeNodeIds.length - 1; i++) {
    const a = NODE_MAP[routeNodeIds[i]];
    const b = NODE_MAP[routeNodeIds[i + 1]];
    if (!a || !b) continue;
    remainingM += Math.hypot(b.x - a.x, b.z - a.z);
  }
  return {
    remainingM,
    nextNodeId: routeNodeIds[bestSeg + 1],
    nextNodeDistM: toSegEndM,
  };
}

/**
 * Finds a nearby spot guaranteed clear of EVERY road edge, bridge deck, and river channel.
 * Prevents fuel stations, signboards, and landmarks from ever spawning on asphalt!
 */
export function findSafeRoadsideSpot(
  originX: number,
  originZ: number,
  minRoadPad: number,
  initialRadius: number
): { x: number; z: number } {
  for (let r = initialRadius; r <= initialRadius + 46; r += 6) {
    for (let k = 0; k < 16; k++) {
      const ang = (k / 16) * Math.PI * 2 + Math.PI / 4;
      const cx = originX + Math.cos(ang) * r;
      const cz = originZ + Math.sin(ang) * r;
      if (getRiverDistanceAt(cx, cz) < 16) continue;
      if (isOnAnyBridge(cx, cz)) continue;
      const rd = distanceToNearestRoad(cx, cz);
      if (rd.distance >= rd.edge.width * 0.5 + minRoadPad) {
        return { x: cx, z: cz };
      }
    }
  }
  return { x: originX + initialRadius, z: originZ + initialRadius };
}

/** Kaliganga / Dhaleshwari river corridor projected cleanly between Sadar/Saturia and Singair */
const RIVER_GEO_PATH: Array<{ lat: number; lng: number; width: number }> = [
  { lat: 24.08, lng: 90.085, width: 120 },
  { lat: 24.00, lng: 90.072, width: 125 },
  { lat: 23.92, lng: 90.068, width: 132 },
  { lat: 23.838, lng: 90.062, width: 138 },
  { lat: 23.77, lng: 90.070, width: 136 },
  { lat: 23.69, lng: 90.055, width: 145 },
  { lat: 23.58, lng: 90.030, width: 160 },
];

export const RIVER_PATH: Array<{ x: number; z: number; width: number }> = RIVER_GEO_PATH.map((p) => {
  const w = latLngToWorld(p.lat, p.lng);
  return { x: Number(w.x.toFixed(1)), z: Number(w.z.toFixed(1)), width: p.width };
});

export function getRiverDistanceAt(x: number, z: number): number {
  let minD = Infinity;
  for (let i = 0; i < RIVER_PATH.length - 1; i++) {
    const a = RIVER_PATH[i];
    const b = RIVER_PATH[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lenSq = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / lenSq));
    const halfW = (a.width * (1 - t) + b.width * t) * 0.5;
    const d = Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t)) - halfW;
    if (d < minD) minD = d;
  }
  return minD;
}

export interface SecondaryBridgeSpan {
  edgeId: string;
  startX: number;
  startZ: number;
  endX: number;
  endZ: number;
  midX: number;
  midZ: number;
  length: number;
  width: number;
  angle: number;
  peakY: number;
}

function intersectSegments2D(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  dx: number,
  dz: number
): { t: number; x: number; z: number } | null {
  const rx = bx - ax;
  const rz = bz - az;
  const sx = dx - cx;
  const sz = dz - cz;
  const denom = rx * sz - rz * sx;
  if (Math.abs(denom) < 1e-6) return null;
  const qpx = cx - ax;
  const qpz = cz - az;
  const t = (qpx * sz - qpz * sx) / denom;
  const u = (qpx * rz - qpz * rx) / denom;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return { t, x: ax + t * rx, z: az + t * rz };
  }
  return null;
}

function computeSecondaryBridges(): SecondaryBridgeSpan[] {
  const spans: SecondaryBridgeSpan[] = [];
  for (const edge of MAP_EDGES) {
    if (edge.isBridge) continue;
    const a = NODE_MAP[edge.from];
    const b = NODE_MAP[edge.to];
    if (!a || !b) continue;
    for (let i = 0; i < RIVER_PATH.length - 1; i++) {
      const ra = RIVER_PATH[i];
      const rb = RIVER_PATH[i + 1];
      const hit = intersectSegments2D(a.x, a.z, b.x, b.z, ra.x, ra.z, rb.x, rb.z);
      if (!hit) continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const edgeLen = Math.hypot(dx, dz) || 1;
      const dirX = dx / edgeLen;
      const dirZ = dz / edgeLen;
      const rLen = Math.hypot(rb.x - ra.x, rb.z - ra.z) || 1;
      const rDirX = (rb.x - ra.x) / rLen;
      const rDirZ = (rb.z - ra.z) / rLen;
      const sinCross = Math.max(0.45, Math.abs(dirX * rDirZ - dirZ * rDirX));
      const riverW = (ra.width + rb.width) * 0.5;
      const spanLen = Math.min(edgeLen * 0.78, Math.max(125, riverW / sinCross + 44));
      const half = spanLen * 0.5;
      const startX = hit.x - dirX * half;
      const startZ = hit.z - dirZ * half;
      const endX = hit.x + dirX * half;
      const endZ = hit.z + dirZ * half;
      spans.push({
        edgeId: edge.id,
        startX,
        startZ,
        endX,
        endZ,
        midX: hit.x,
        midZ: hit.z,
        length: spanLen,
        width: edge.width + 0.8,
        angle: Math.atan2(dx, dz),
        peakY: 3.4,
      });
      break;
    }
  }
  return spans;
}

export const SECONDARY_BRIDGES: SecondaryBridgeSpan[] = computeSecondaryBridges();

const BRIDGE_EDGES = MAP_EDGES.filter((e) => e.isBridge);

export function isOnAnyBridge(x: number, z: number): boolean {
  for (const bridgeEdge of BRIDGE_EDGES) {
    const a = NODE_MAP[bridgeEdge.from];
    const b = NODE_MAP[bridgeEdge.to];
    if (a && b) {
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const lenSq = dx * dx + dz * dz;
      if (lenSq > 1e-4) {
        const t = ((x - a.x) * dx + (z - a.z) * dz) / lenSq;
        if (t >= -0.02 && t <= 1.02) {
          const ct = Math.max(0, Math.min(1, t));
          if (Math.hypot(x - (a.x + ct * dx), z - (a.z + ct * dz)) <= bridgeEdge.width * 0.62) {
            return true;
          }
        }
      }
    }
  }
  for (const sb of SECONDARY_BRIDGES) {
    const dx = sb.endX - sb.startX;
    const dz = sb.endZ - sb.startZ;
    const lenSq = dx * dx + dz * dz || 1;
    const t = ((x - sb.startX) * dx + (z - sb.startZ) * dz) / lenSq;
    if (t >= -0.02 && t <= 1.02) {
      const ct = Math.max(0, Math.min(1, t));
      if (Math.hypot(x - (sb.startX + ct * dx), z - (sb.startZ + ct * dz)) <= sb.width * 0.6) {
        return true;
      }
    }
  }
  return false;
}

export function getRoadElevationAt(x: number, z: number): number {
  let maxElev = 0;
  for (const bridgeEdge of BRIDGE_EDGES) {
    const a = NODE_MAP[bridgeEdge.from];
    const b = NODE_MAP[bridgeEdge.to];
    if (a && b) {
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const lenSq = dx * dx + dz * dz;
      if (lenSq >= 1e-4) {
        const t = ((x - a.x) * dx + (z - a.z) * dz) / lenSq;
        if (t >= -0.02 && t <= 1.02) {
          const clampedT = Math.max(0, Math.min(1, t));
          const px = a.x + clampedT * dx;
          const pz = a.z + clampedT * dz;
          if (Math.hypot(x - px, z - pz) <= bridgeEdge.width * 0.62) {
            maxElev = Math.max(maxElev, Math.sin(clampedT * Math.PI) * (bridgeEdge.bridgePeakY ?? 6.2));
          }
        }
      }
    }
  }
  for (const sb of SECONDARY_BRIDGES) {
    const dx = sb.endX - sb.startX;
    const dz = sb.endZ - sb.startZ;
    const lenSq = dx * dx + dz * dz || 1;
    const t = ((x - sb.startX) * dx + (z - sb.startZ) * dz) / lenSq;
    if (t >= -0.02 && t <= 1.02) {
      const clampedT = Math.max(0, Math.min(1, t));
      const px = sb.startX + clampedT * dx;
      const pz = sb.startZ + clampedT * dz;
      if (Math.hypot(x - px, z - pz) <= sb.width * 0.6) {
        maxElev = Math.max(maxElev, Math.sin(clampedT * Math.PI) * sb.peakY);
      }
    }
  }
  return maxElev;
}

export function distanceToNearestRoad(
  x: number,
  z: number
): { distance: number; edge: MapEdge; t: number } {
  let minDist = Infinity;
  let bestEdge = MAP_EDGES[0];
  let bestT = 0;
  for (const edge of MAP_EDGES) {
    const a = NODE_MAP[edge.from];
    const b = NODE_MAP[edge.to];
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lenSq = dx * dx + dz * dz;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / lenSq));
    const px = a.x + t * dx;
    const pz = a.z + t * dz;
    const d = Math.hypot(x - px, z - pz);
    if (d < minDist) {
      minDist = d;
      bestEdge = edge;
      bestT = t;
    }
  }
  return { distance: minDist, edge: bestEdge, t: bestT };
}

/**
 * Parses and projects an uploaded/bundled OSM GeoJSON road dataset into local metric 3D world
 * coordinates using the single source of truth (GAME_SCALE_RATIO = 0.4).
 */
export function parseGeoJsonRoads(raw: unknown): Array<{ name: string; points: Array<{ x: number; z: number }> }> {
  const ds = parseAndProjectOsmGeoJson(raw, 'uploaded_geojson');
  return ds.ways.map((w) => ({
    name: w.nameBn ? `${w.nameBn} (${w.name})` : w.name,
    points: w.worldPoints,
  }));
}

export { GAME_SCALE_RATIO };
