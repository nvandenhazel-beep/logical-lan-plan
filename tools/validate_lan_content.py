#!/usr/bin/env python3
"""
Content-validator voor LAN-PLAN (data/lan/*.json).
Controleert JSON-schema, unieke IDs, sluitende sequentiële level-keten,
maxMistakes === 3, geldige IPv4/CIDR-notaties, poortverwijzingen en hints.
"""

from __future__ import annotations

import ipaddress
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data" / "lan"

VALID_DEVICE_TYPES = {"pc", "server", "switch", "router"}
VALID_MEDIA = {"copper", "fiber", "console"}
VALID_CABLES = {"straight", "crossover", "fiber", "console"}
VALID_OBJECTIVES = {
    "ping_succeeds",
    "ping_blocked",
    "link_up",
    "vlsm_valid",
    "native_vlan_match",
    "trunk_allowed_exact",
    "port_shutdown",
}


def check_cidr(value: str, context: str, errors: list[str]) -> None:
    try:
        ipaddress.IPv4Interface(value)
    except ValueError as exc:
        errors.append(f"{context}: ongeldige CIDR '{value}' ({exc})")


def check_ip(value: str, context: str, errors: list[str]) -> None:
    if not value or value.startswith("slot:"):
        return
    try:
        ipaddress.IPv4Address(value)
    except ValueError as exc:
        errors.append(f"{context}: ongeldig IPv4-adres '{value}' ({exc})")


def validate() -> int:
    errors: list[str] = []

    worlds_path = DATA_DIR / "worlds.json"
    levels_path = DATA_DIR / "levels.json"
    devices_path = DATA_DIR / "devices.json"
    ios_path = DATA_DIR / "ios_templates.json"

    for p in (worlds_path, levels_path, devices_path, ios_path):
        if not p.exists():
            errors.append(f"Ontbrekend databestand: {p}")

    if errors:
        for e in errors:
            print(f"[FOUT] {e}")
        return 1

    worlds = json.loads(worlds_path.read_text(encoding="utf-8"))
    levels = json.loads(levels_path.read_text(encoding="utf-8"))
    devices_catalog = json.loads(devices_path.read_text(encoding="utf-8"))
    ios_templates = json.loads(ios_path.read_text(encoding="utf-8"))

    # 1. Werelden controleren
    world_ids: set[str] = set()
    for w in worlds:
        wid = w.get("id")
        if not wid or wid in world_ids:
            errors.append(f"Ongeldige of dubbele wereld-id: {wid}")
        world_ids.add(wid)
        for req in ("title", "ccnaScope", "order", "endlessTitle"):
            if req not in w:
                errors.append(f"Wereld {wid} mist veld '{req}'")

    # 2. Apparaten- en IOS-catalogus basischeck
    for dt in VALID_DEVICE_TYPES:
        if dt not in devices_catalog.get("deviceTypes", {}):
            errors.append(f"devices.json mist deviceType '{dt}'")
    for ct in VALID_CABLES:
        if ct not in devices_catalog.get("cableTypes", {}):
            errors.append(f"devices.json mist cableType '{ct}'")
    if not ios_templates.get("concepts"):
        errors.append("ios_templates.json bevat geen concepts")

    # 3. Levels controleren
    level_ids: set[str] = set()
    prev_id = None

    for idx, lvl in enumerate(levels):
        lid = lvl.get("id")
        if not lid or lid in level_ids:
            errors.append(f"Ongeldige of dubbele level-id: {lid}")
        level_ids.add(lid)

        if lvl.get("worldId") not in world_ids:
            errors.append(f"{lid}: onbekende worldId '{lvl.get('worldId')}'")

        if lvl.get("maxMistakes") != 3:
            errors.append(f"{lid}: maxMistakes moet 3 zijn (kreeg {lvl.get('maxMistakes')})")

        if not lvl.get("ccnaRef"):
            errors.append(f"{lid}: mist ccnaRef")
        if not lvl.get("scenario") or not str(lvl.get("scenario")).strip():
            errors.append(f"{lid}: mist scenario")
        comp_eff = str(lvl.get("completionEffect") or "").strip()
        if not comp_eff:
            errors.append(f"{lid}: mist completionEffect")
        elif not comp_eff.endswith((".", "!", "?")):
            errors.append(f"{lid}: completionEffect moet eindigen met een punt, uitroepteken of vraagteken")
        elif ". " in comp_eff or "! " in comp_eff or "? " in comp_eff:
            errors.append(f"{lid}: completionEffect moet exact 1 zin zijn (kreeg '{comp_eff}')")
        if not lvl.get("hints"):
            errors.append(f"{lid}: moet minimaal 1 hint bevatten")
        if not lvl.get("referenceSolution"):
            errors.append(f"{lid}: mist referenceSolution")

        # Sequentiële keten checken
        req_id = lvl.get("requiresLevelId")
        if idx == 0:
            if req_id is not None:
                errors.append(f"{lid}: eerste level moet requiresLevelId=null hebben")
        else:
            if req_id != prev_id:
                errors.append(
                    f"{lid}: sequentiële keten verbroken (verwacht requiresLevelId='{prev_id}', kreeg '{req_id}')"
                )
        prev_id = lid

        # VLSM-spec checken
        vlsm = lvl.get("vlsmSpec")
        slot_ids: set[str] = set()
        if vlsm:
            check_cidr(vlsm["baseCidr"], f"{lid}.vlsmSpec.baseCidr", errors)
            for s in vlsm.get("slots", []):
                slot_ids.add(s["id"])
                if s.get("neededHosts", 0) < 1:
                    errors.append(f"{lid}: VLSM-slot {s['id']} heeft ongeldige neededHosts")

        # Apparaten & poorten checken
        dev_ids: set[str] = set()
        port_keys: set[str] = set()
        for dev in lvl.get("devices", []):
            did = dev["id"]
            if did in dev_ids:
                errors.append(f"{lid}: dubbele device-id '{did}'")
            dev_ids.add(did)
            if dev.get("type") not in VALID_DEVICE_TYPES:
                errors.append(f"{lid}:{did}: ongeldig type '{dev.get('type')}'")
            if dev.get("ip"):
                check_cidr(dev["ip"], f"{lid}:{did}.ip", errors)
            if dev.get("gateway"):
                check_ip(dev["gateway"], f"{lid}:{did}.gateway", errors)
            if dev.get("subnetSlot") and dev["subnetSlot"] not in slot_ids:
                errors.append(f"{lid}:{did}: onbekende subnetSlot '{dev['subnetSlot']}'")

            for p in dev.get("ports", []):
                pk = f"{did}:{p['name']}"
                if pk in port_keys:
                    errors.append(f"{lid}: dubbele poort '{pk}'")
                port_keys.add(pk)
                if p.get("media") not in VALID_MEDIA:
                    errors.append(f"{lid}:{pk}: ongeldige media '{p.get('media')}'")
                if p.get("ip"):
                    check_cidr(p["ip"], f"{lid}:{pk}.ip", errors)

        # Initiële kabels en referentie-kabels checken
        for section_name, cables in (
            ("initialState.cables", lvl.get("initialState", {}).get("cables", [])),
            ("referenceSolution.cables", lvl.get("referenceSolution", {}).get("cables", [])),
        ):
            for c in cables:
                if c.get("from") not in port_keys:
                    errors.append(f"{lid}.{section_name}: onbekende bronpoort '{c.get('from')}'")
                if c.get("to") not in port_keys:
                    errors.append(f"{lid}.{section_name}: onbekende doelpoort '{c.get('to')}'")
                if c.get("type") not in VALID_CABLES:
                    errors.append(f"{lid}.{section_name}: ongeldig kabeltype '{c.get('type')}'")

        # Objectives checken
        for obj in lvl.get("objectives", []):
            otype = obj.get("type")
            if otype not in VALID_OBJECTIVES:
                errors.append(f"{lid}: onbekend objective-type '{otype}'")
            if otype in ("ping_succeeds", "ping_blocked"):
                if obj.get("from") not in dev_ids or obj.get("to") not in dev_ids:
                    errors.append(f"{lid}: ping objective verwijst naar onbekend apparaat")
            if otype == "port_shutdown" and obj.get("port") not in port_keys:
                errors.append(f"{lid}: port_shutdown verwijst naar onbekende poort '{obj.get('port')}'")

    if errors:
        print(f"Validatie gefaald met {len(errors)} fout(en):")
        for err in errors:
            print(f"  - {err}")
        return 1

    print(
        f"OK: {len(worlds)} werelden, {len(levels)} MVP-levels, devices.json en ios_templates.json gevalideerd (0 fouten)."
    )
    return 0


if __name__ == "__main__":
    sys.exit(validate())
