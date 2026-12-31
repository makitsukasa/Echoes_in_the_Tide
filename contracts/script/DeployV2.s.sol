// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Script, console2} from "forge-std/Script.sol";
import {OceanV2} from "../src/OceanV2.sol";

/// @notice New-contract deployment recipe. Foundry simulates by default.
/// No existing address is modified and no private key is read by this script.
contract DeployV2Script is Script {
    function run() external returns (OceanV2 ocean) {
        vm.startBroadcast();
        ocean = new OceanV2();
        vm.stopBroadcast();
        console2.log("OceanV2:", address(ocean));
        console2.log("BottleV2:", address(ocean.bottle()));
        console2.log("Version:", ocean.version());
    }
}
