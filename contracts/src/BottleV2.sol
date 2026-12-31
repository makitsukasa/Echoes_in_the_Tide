// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";
import "@openzeppelin/contracts/token/ERC721/extensions/ERC721Enumerable.sol";

/// @notice Owner-enumerable bottles. The only issuer is the immutable Ocean.
/// There is no admin that can change the issuer or rewrite a token URI.
contract BottleV2 is ERC721URIStorage, ERC721Enumerable {
    error OnlyOcean();
    error ReturnToOcean();

    address public immutable ocean;
    uint256 public nextTokenId;

    constructor(address ocean_) ERC721("Bottle", "BTL") {
        ocean = ocean_;
    }

    modifier onlyOcean() {
        if (msg.sender != ocean) revert OnlyOcean();
        _;
    }

    function mintToOcean(string memory uri) external onlyOcean returns (uint256 tokenId) {
        tokenId = nextTokenId++;
        _mint(ocean, tokenId);
        _setTokenURI(tokenId, uri);
    }

    function transferFromOcean(uint256 tokenId, address to) external onlyOcean {
        _safeTransfer(ocean, to, tokenId, "");
    }

    // Once picked up, a bottle may be transferred normally, but it cannot be sent
    // back to the Ocean. This preserves the one-time claim invariant and prevents
    // trapping a previously claimed NFT in the contract.
    function _update(address to, uint256 tokenId, address auth)
        internal
        override(ERC721, ERC721Enumerable)
        returns (address)
    {
        if (to == ocean && _ownerOf(tokenId) != address(0)) revert ReturnToOcean();
        return super._update(to, tokenId, auth);
    }

    function _increaseBalance(address account, uint128 value)
        internal
        override(ERC721, ERC721Enumerable)
    {
        super._increaseBalance(account, value);
    }

    function tokenURI(uint256 tokenId)
        public
        view
        override(ERC721, ERC721URIStorage)
        returns (string memory)
    {
        return super.tokenURI(tokenId);
    }

    function supportsInterface(bytes4 interfaceId)
        public
        view
        override(ERC721URIStorage, ERC721Enumerable)
        returns (bool)
    {
        return super.supportsInterface(interfaceId);
    }
}
