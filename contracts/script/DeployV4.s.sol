// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
import {Script, console2} from "forge-std/Script.sol";
import {OceanV4} from "../src/OceanV4.sol";

/// @notice Optional new deployment recipe. No key is read here and simulation
/// is the normal default. Do not broadcast without the user's separate decision.
contract DeployV4Script is Script {
    function run() external returns (OceanV4 ocean) {
        vm.startBroadcast();
        ocean = new OceanV4();
        vm.stopBroadcast();
        console2.log("OceanV4:", address(ocean));
        console2.log("BottleV4:", address(ocean.bottle()));
        console2.log("Version:", ocean.version());
        console2.log("Messages:", ocean.GENERATED_VARIANTS());
    }
}
