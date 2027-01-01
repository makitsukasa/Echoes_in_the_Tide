// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Script, console2} from "forge-std/Script.sol";
import {OceanV3} from "../src/OceanV3.sol";

/// @notice New-contract deployment recipe. Foundry simulates by default.
/// No existing address is modified and no private key is read by this script.
contract DeployV2Script is Script {
    function run() external returns (OceanV3 ocean) {
        vm.startBroadcast();
        ocean = new OceanV3();
        vm.stopBroadcast();
        console2.log("OceanV3:", address(ocean));
        console2.log("BottleV2 (OceanV3 instance):", address(ocean.bottle()));
        console2.log("Version:", ocean.version());
    }
}
